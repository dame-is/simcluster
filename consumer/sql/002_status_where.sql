-- For a schema made from 001_simcluster.sql before 20 December 2026. 001 now
-- has the same change, so a schema made since doesn't need this; running it
-- there changes nothing.
--
-- Supabase loads pg-safeupdate for the Data API's role, and it refuses any
-- UPDATE without a WHERE, inside functions too. Nine updates of the one-row
-- table simcluster.status had none, so the consumer stopped at its first
-- set_labels. Each now says "where id" (id is that row's primary key, always
-- true). create or replace keeps the functions' owners and grants.

begin;

create or replace function simcluster.ingest(
	p_events jsonb,
	p_cursor bigint default null,
	p_seen bigint default null,
	p_accounts jsonb default null,
	p_source text default 'live'
)
returns integer
language plpgsql
set search_path = ''
as $$
declare
	stored integer := 0;
	n integer;
	earliest timestamptz;
begin
	if p_source not in ('live', 'backfill') then
		raise exception 'ingest: unknown source %', p_source;
	end if;

	-- Follows and blocks of tracked accounts join the graph. A late one (an
	-- old record sent again) still counts here, though it is not news.
	insert into simcluster.graph_records (actor, kind, rkey, subject, made_at, seen_at)
	select e.actor, e.kind, e.rkey, e.subject, e.made,
		case when p_source = 'live' then e.at else now() end
	from jsonb_populate_recordset(null::simcluster.incoming, p_events) e
	where e.op = 'create'
		and e.kind in ('follow', 'block')
		and e.subject is distinct from e.actor
		and exists (select 1 from simcluster.accounts a where a.did = e.subject)
	on conflict (actor, kind, rkey) do nothing;

	-- Creates and updates.
	insert into simcluster.events
		(at, made_at, actor, collection, rkey, op, kind, subject, quoted, mentions, rev, source)
	select e.at, e.made, e.actor, e.collection, e.rkey, e.op, e.kind,
		e.subject, e.quoted, e.mentions, e.rev, p_source
	from jsonb_populate_recordset(null::simcluster.incoming, p_events) e
	where e.op <> 'delete' and not coalesce(e.late, false)
	on conflict (actor, collection, rkey, op, once) do nothing;
	get diagnostics n = row_count;
	stored := stored + n;

	-- Deletes, with what the original was about: from the graph for an
	-- unfollow or unblock, from the last week's events for the rest.
	insert into simcluster.events
		(at, made_at, actor, collection, rkey, op, kind, subject, rev, source)
	select d.at, null, d.actor, d.collection, d.rkey, 'delete', d.kind,
		coalesce(
			(select g.subject from simcluster.graph_records g
				where g.actor = d.actor
					and g.kind = simcluster.graph_kind(d.collection)
					and g.rkey = d.rkey),
			(select c.subject from simcluster.events c
				where c.actor = d.actor and c.collection = d.collection
					and c.rkey = d.rkey and c.op = 'create' and c.once = '')
		),
		d.rev, p_source
	from jsonb_populate_recordset(null::simcluster.incoming, p_events) d
	where d.op = 'delete'
	on conflict (actor, collection, rkey, op, once) do nothing;
	get diagnostics n = row_count;
	stored := stored + n;

	update simcluster.graph_records g
	set gone_at = d.at
	from jsonb_populate_recordset(null::simcluster.incoming, p_events) d
	where d.op = 'delete'
		and g.actor = d.actor
		and g.kind = simcluster.graph_kind(d.collection)
		and g.rkey = d.rkey
		and g.gone_at is null;

	-- A delete for a record never read: remember it a while, so a read
	-- already under way can't bring it back.
	insert into simcluster.graph_records (actor, kind, rkey, subject, seen_at, gone_at)
	select d.actor, simcluster.graph_kind(d.collection), d.rkey, null, now(), d.at
	from jsonb_populate_recordset(null::simcluster.incoming, p_events) d
	where d.op = 'delete' and simcluster.graph_kind(d.collection) is not null
	on conflict (actor, kind, rkey) do nothing;

	update simcluster.accounts a
	set last_active_at = m.at
	from (
		select e.actor, max(e.at) as at
		from jsonb_populate_recordset(null::simcluster.incoming, p_events) e
		where not coalesce(e.late, false)
		group by e.actor
	) m
	where a.did = m.actor and (a.last_active_at is null or a.last_active_at < m.at);

	if p_accounts is not null then
		update simcluster.accounts a
		set status = case when s.active then 'active' else coalesce(s.status, 'inactive') end,
			updated_at = now()
		from jsonb_to_recordset(p_accounts) as s(did text, active boolean, status text)
		where a.did = s.did;
	end if;

	if p_source = 'live' then
		select min(e.at) into earliest
		from jsonb_populate_recordset(null::simcluster.incoming, p_events) e
		where not coalesce(e.late, false);

		update simcluster.status
		set cursor_us = greatest(cursor_us, p_cursor),
			seen_us = greatest(seen_us, p_seen, p_cursor),
			live_since = least(live_since, earliest),
			heartbeat_at = now()
		where id;
	end if;

	return stored;
end;
$$;

create or replace function simcluster.report(
	p_version text default null,
	p_lanes integer default null,
	p_tracked integer default null,
	p_started boolean default false,
	p_collections text[] default null
)
returns simcluster.status
language sql
set search_path = ''
as $$
	insert into simcluster.coverage (since, collections)
	select now(), p_collections
	where p_collections is not null
		and p_collections is distinct from (
			select c.collections from simcluster.coverage c order by c.since desc limit 1
		);

	update simcluster.status
	set version = coalesce(p_version, version),
		lanes = coalesce(p_lanes, lanes),
		tracked = coalesce(p_tracked, tracked),
		started_at = case when p_started then now() else started_at end,
		heartbeat_at = now()
	where id
	returning *;
$$;

create or replace function simcluster.set_labels(
	p_labels jsonb,
	p_cursor text default null,
	p_full boolean default false
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
	r record;
	cur text[];
	added integer := 0;
	removed integer := 0;
	noticed integer := 0;
begin
	for r in
		select distinct on (l.uri, l.val)
			l.uri as did,
			l.val,
			not coalesce(l.neg, false) and (l.exp is null or l.exp > now()) as has,
			case
				when not coalesce(l.neg, false) and l.exp is not null and l.exp <= now() then l.exp
				else l.cts
			end as at
		from jsonb_to_recordset(p_labels) as l(uri text, val text, neg boolean, cts timestamptz, exp timestamptz)
		where l.val in ('simcluster', 'simcluster-friends') and l.uri like 'did:%'
		order by l.uri, l.val, l.cts desc
	loop
		select a.labels into cur from simcluster.accounts a where a.did = r.did;
		if r.has and (cur is null or not (r.val = any (cur))) then
			insert into simcluster.accounts (did, labels, first_labeled_at)
			values (r.did, array[r.val], r.at)
			on conflict (did) do update
			set labels = array(
					select distinct x from unnest(simcluster.accounts.labels || r.val) as x order by x
				),
				first_labeled_at = least(simcluster.accounts.first_labeled_at, r.at),
				updated_at = now();
			insert into simcluster.membership (at, did, label, change, source)
			values (r.at, r.did, r.val, 'added', 'labeler')
			on conflict do nothing;
			added := added + 1;
		elsif not r.has and cur is not null and r.val = any (cur) then
			update simcluster.accounts
			set labels = array_remove(labels, r.val), updated_at = now()
			where did = r.did;
			insert into simcluster.membership (at, did, label, change, source)
			values (r.at, r.did, r.val, 'removed', 'labeler')
			on conflict do nothing;
			removed := removed + 1;
		end if;
	end loop;

	if p_full then
		-- Labels the labeler no longer has at all.
		for r in
			select a.did, x.val
			from simcluster.accounts a
			cross join lateral unnest(a.labels) as x(val)
			where not exists (
				select 1
				from jsonb_to_recordset(p_labels) as l(uri text, val text)
				where l.uri = a.did and l.val = x.val
			)
		loop
			update simcluster.accounts
			set labels = array_remove(labels, r.val), updated_at = now()
			where did = r.did;
			insert into simcluster.membership (at, did, label, change, source)
			values (now(), r.did, r.val, 'removed', 'reconcile')
			on conflict do nothing;
			removed := removed + 1;
		end loop;

		-- Accounts in the saved graph that were labelled then and are not
		-- now, noticed for the first time.
		insert into simcluster.membership (at, did, label, change, source)
		select now(), a.did, a.graph_label, 'removed', 'reconcile'
		from simcluster.accounts a
		where a.graph_label is not null
			and cardinality(a.labels) = 0
			and not exists (select 1 from simcluster.membership m where m.did = a.did);
		get diagnostics noticed = row_count;
		removed := removed + noticed;
	end if;

	update simcluster.status
	set labels_cursor = coalesce(p_cursor, labels_cursor),
		labels_read_at = now()
	where id;

	return jsonb_build_object(
		'added', added,
		'removed', removed,
		'members', (select count(*) from simcluster.accounts where member),
		'tracked', (select count(*) from simcluster.accounts)
	);
end;
$$;

create or replace function simcluster.graph_read(p_at timestamptz default now())
returns void
language sql
set search_path = ''
as $$
	update simcluster.status set graph_read_at = p_at where id;
$$;

create or replace function simcluster.prune(p_keep interval default '7 days')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
	rolled date;
	cutoff timestamptz;
	events_gone integer := 0;
	graph_gone integer := 0;
	n integer;
begin
	select rolled_through into rolled from simcluster.status;
	if rolled is null then
		return jsonb_build_object('events', 0, 'graph', 0, 'waiting', 'nothing rolled up yet');
	end if;
	-- Never before a day has been rolled up.
	cutoff := least(now() - p_keep, (rolled + 1)::timestamp at time zone 'UTC');

	delete from simcluster.events e
	where e.at < cutoff
		and not (
			e.kind in ('follow', 'unfollow', 'block', 'unblock')
			and exists (select 1 from simcluster.accounts a where a.did = e.subject)
		);
	get diagnostics events_gone = row_count;

	delete from simcluster.graph_records
	where gone_at is not null
		and ((subject is null and gone_at < now() - interval '2 days') or gone_at < now() - interval '30 days');
	get diagnostics graph_gone = row_count;

	update simcluster.status set pruned_at = now() where id;
	return jsonb_build_object('events', events_gone, 'graph', graph_gone);
end;
$$;

create or replace function simcluster.tick(p_seen bigint default null, p_now timestamptz default now())
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
	s simcluster.status;
	caught timestamptz;
	mark timestamptz;
	first_day date;
	d date;
	sampled integer := 0;
	skipped integer := 0;
	rolled integer := 0;
	snapped integer := 0;
	pruned jsonb;
begin
	update simcluster.status
	set seen_us = greatest(seen_us, p_seen), heartbeat_at = p_now
	where id
	returning * into s;

	if s.seen_us is null or s.live_since is null then
		return jsonb_build_object('waiting', 'no live events yet');
	end if;
	caught := least(p_now, to_timestamp(s.seen_us / 1000000.0));

	-- Activity, every five minutes, from half an hour after the stream's
	-- first moment (so the first window is whole).
	mark := coalesce(
		s.sampled_through + interval '5 minutes',
		date_bin('5 minutes', s.live_since + interval '30 minutes', timestamptz '2000-01-01')
			+ interval '5 minutes'
	);
	while mark <= caught and sampled + skipped < 288 loop
		if exists (
			select 1 from simcluster.outages o
			where o.started < mark and o.ended > mark - interval '30 minutes'
		) then
			skipped := skipped + 1;
		else
			perform simcluster.sample_activity(mark);
			sampled := sampled + 1;
		end if;
		update simcluster.status set sampled_through = mark where id;
		mark := mark + interval '5 minutes';
	end loop;

	-- Roll up each whole day once it is over. The first day rolled is the
	-- first whole day there are events for.
	if s.rolled_through is null then
		select (min(e.at) at time zone 'UTC')::date + 1 into first_day from simcluster.events e;
	else
		first_day := s.rolled_through + 1;
	end if;
	d := first_day;
	while d is not null and d < (caught at time zone 'UTC')::date and rolled < 3 loop
		perform simcluster.rollup_day(d);
		update simcluster.status set rolled_through = d where id;
		rolled := rolled + 1;
		d := d + 1;
	end loop;

	-- Closeness, once a day, once the graph has been read in full.
	if s.graph_read_at is not null
		and (s.closeness_through is null or s.closeness_through < (caught at time zone 'UTC')::date) then
		d := (caught at time zone 'UTC')::date;
		snapped := simcluster.snapshot_closeness(d);
		update simcluster.status set closeness_through = d where id;
	end if;

	-- Old events, hourly.
	if s.pruned_at is null or s.pruned_at < p_now - interval '1 hour' then
		pruned := simcluster.prune();
	end if;

	return jsonb_build_object(
		'caught_up', caught,
		'sampled', sampled,
		'skipped', skipped,
		'rolled', rolled,
		'closeness', snapped,
		'pruned', pruned
	);
end;
$$;

commit;
