-- The simcluster as Jetstream shows it: what the cluster's accounts do on
-- the network, who they follow, block and interact with, who is active, and
-- who joins and leaves. Written by the consumer in consumer/ (service role),
-- read by the site (anon). consumer/README.md says how it fits together.
--
-- Run once, as a whole, in the SQL editor or with the Supabase MCP's
-- apply_migration. It is safe to run again only on an empty schema: it
-- creates, it does not alter.

begin;

create schema if not exists simcluster;
comment on schema simcluster is
	'The simcluster as Jetstream shows it: records (Bluesky''s, and any other collections listed in simcluster.coverage) by the accounts the labeler mods.ver.ooo labels simcluster or simcluster-friends, the follows and blocks between them, activity samples, daily roll-ups, and joins and leaves. Written by the simcluster consumer (consumer/ in dame-is/simcluster) with the service role. Public read.';

-- Each migration also revokes the functions it creates, as this one does at
-- its end (where.test.ts checks).
alter default privileges in schema simcluster revoke execute on functions from public;

-- ——— Who is tracked ———

create table simcluster.accounts (
	did text primary key,
	handle text,
	labels text[] not null default '{}',
	member boolean generated always as (cardinality(labels) > 0) stored,
	label text generated always as (
		case
			when 'simcluster' = any (labels) then 'simcluster'
			when 'simcluster-friends' = any (labels) then 'simcluster-friends'
		end
	) stored,
	graph_label text,
	community text,
	subgroup text,
	graph_index integer,
	pds text,
	status text not null default 'active',
	first_labeled_at timestamptz,
	last_active_at timestamptz,
	graph_read_at timestamptz,
	added_at timestamptz not null default now(),
	updated_at timestamptz not null default now()
);
comment on table simcluster.accounts is
	'Every account the consumer follows on Jetstream: everyone the labeler labels simcluster or simcluster-friends now, everyone it ever has (labels empty, member false), and everyone in the Map''s saved graph. Public read.';
comment on column simcluster.accounts.labels is 'The labeler''s labels it has now: simcluster, simcluster-friends, both or neither.';
comment on column simcluster.accounts.label is 'simcluster if it has that label, else simcluster-friends if it has that, else null: the split the Map and Directory use.';
comment on column simcluster.accounts.graph_label is 'Its label in static/graph/simcluster.json (19 December 2026), if it is in that file.';
comment on column simcluster.accounts.community is 'Its community on the Map (A, B, C), from the saved graph. Null for accounts that joined after it.';
comment on column simcluster.accounts.subgroup is 'Its finer community on the Map (A1, B2 and so on: the Map''s first split). Null where community is.';
comment on column simcluster.accounts.graph_index is 'Its position in the saved graph''s nodes, which is how the Map places it.';
comment on column simcluster.accounts.status is 'active, or what Jetstream last said instead: deactivated, deleted, takendown, suspended.';
comment on column simcluster.accounts.last_active_at is 'When the newest record the consumer has seen from it was made.';
comment on column simcluster.accounts.graph_read_at is 'When its follows and blocks were last read in full from its own PDS.';

create index accounts_member on simcluster.accounts (member);

create table simcluster.membership (
	id bigint generated always as identity primary key,
	at timestamptz not null,
	did text not null,
	label text not null,
	change text not null check (change in ('added', 'removed')),
	source text not null check (source in ('labeler', 'reconcile')),
	unique (did, label, change, at)
);
comment on table simcluster.membership is
	'Joins and leaves: a label put on or taken off by the labeler. at is the label''s own time where the labeler gives one (source labeler), or when the consumer noticed (source reconcile: a label missing from a full read, or an account in the saved graph found unlabelled). Kept for good. Public read.';

create index membership_at on simcluster.membership (at);

-- ——— What they do ———

create table simcluster.events (
	id bigint generated always as identity primary key,
	at timestamptz not null,
	made_at timestamptz,
	actor text not null,
	collection text not null,
	rkey text not null,
	op text not null check (op in ('create', 'update', 'delete')),
	kind text not null,
	subject text,
	quoted text,
	mentions text[],
	rev text,
	source text not null default 'live' check (source in ('live', 'backfill', 'reconcile')),
	once text generated always as (case when op = 'update' then coalesce(rev, '') else '' end) stored
);
comment on table simcluster.events is
	'One row for every record a tracked account made, changed or deleted, in the collections the consumer tracks (simcluster.coverage says which, from when). Kept 7 days, except follows, unfollows, blocks and unblocks between tracked accounts, which are kept for good. Public read.';
comment on column simcluster.events.at is 'When the network saw it (Jetstream''s time) for source live; the record''s own createdAt for backfill; when the consumer noticed for reconcile.';
comment on column simcluster.events.made_at is 'The record''s createdAt, as the app that wrote it said. Not checked.';
comment on column simcluster.events.kind is 'post, reply, quote, repost, like, follow, block, listitem, or other (any other collection) for a create; unpost, unrepost, unlike, unfollow, unblock, unlistitem or delete for a delete; update for a change.';
comment on column simcluster.events.subject is 'The account it is about: whose post was replied to, quoted, reposted or liked, who was followed, blocked or listed. On a delete, the original''s subject where the consumer knew it.';
comment on column simcluster.events.quoted is 'On a reply that also quotes a post, the quoted post''s author. A quote that is not a reply has it in subject instead.';
comment on column simcluster.events.mentions is 'Accounts the post mentions, not counting its author.';
comment on column simcluster.events.source is 'live: from Jetstream. backfill: read from the account''s PDS when the consumer started. reconcile: found by the daily read of follows and blocks (a follow or block the stream missed, or one gone without the stream seeing it go).';
comment on column simcluster.events.once is 'What makes a row the same record again: an update''s repo revision, nothing for a create or a delete, which happen once.';

create unique index events_once on simcluster.events (actor, collection, rkey, op, once);
create index events_at on simcluster.events (at);
create index events_actor_at on simcluster.events (actor, at);
create index events_subject_at on simcluster.events (subject, at) where subject is not null;

create table simcluster.graph_records (
	actor text not null,
	kind text not null check (kind in ('follow', 'block')),
	rkey text not null,
	subject text,
	made_at timestamptz,
	seen_at timestamptz not null default now(),
	gone_at timestamptz,
	primary key (actor, kind, rkey)
);
comment on table simcluster.graph_records is
	'Follow and block records between tracked accounts: the cluster''s graph as it stands (gone_at null) and as it was for the last 30 days. A row with no subject is a delete seen for a record never read, kept two days so a read that started before it cannot bring the record back. Follows of accounts outside the cluster are not kept (orbit counts them). Public read.';

create index graph_records_subject on simcluster.graph_records (subject) where gone_at is null;

-- ——— Measures over time ———

create table simcluster.activity (
	at timestamptz primary key,
	active integer not null,
	members integer not null,
	groups jsonb not null
);
comment on table simcluster.activity is
	'Every five minutes: how many members made any record in a tracked collection (simcluster.coverage) in the 30 minutes up to at. groups has the same for each label, community and subgroup, as {"community:A": [active, members], ...}. Counted against membership as it is when sampled. Starts when the consumer first ran; no sample is taken for a window the stream missed (outages). Public read.';

create table simcluster.daily_flows (
	day date not null,
	kind text not null,
	from_group text not null,
	to_group text not null,
	n integer not null,
	actors integer not null,
	primary key (day, kind, from_group, to_group)
);
comment on table simcluster.daily_flows is
	'Interactions per UTC day between groups: replies, quotes, mentions, reposts, likes, follows, blocks and their undoing. A group is an account''s subgroup (A1), or its community where it has no subgroup, or ? for a member not on the saved graph; to_group is outside for accounts not tracked. actors is how many accounts made them. Kept for good. Days before the consumer started come from the backfill, which reads posts, reposts, likes, follows and blocks. Public read.';

create table simcluster.daily_records (
	day date not null,
	grp text not null,
	collection text not null,
	records integer not null,
	actors integer not null,
	primary key (day, grp, collection)
);
comment on table simcluster.daily_records is
	'Records made, changed or deleted per UTC day, per group (as in daily_flows) and collection: what the cluster posts and which apps it uses. Days before the consumer started hold only what the backfill reads. Kept for good. Public read.';

create table simcluster.closeness (
	day date not null,
	did text not null,
	member boolean not null,
	following integer not null,
	followers integer not null,
	mutuals integer not null,
	blocking integer not null,
	blocked_by integer not null,
	interactions_out integer not null,
	interactions_in integer not null,
	records integer not null,
	primary key (day, did)
);
comment on table simcluster.closeness is
	'Once a day, for every tracked account, how close it sits to the cluster: how many members it follows, is followed by, is mutuals with, blocks and is blocked by (as the graph stood at the start of the day); the replies, quotes, mentions, reposts and likes it gave members and got from them in the 7 days before; and its records of any kind in those 7 days. Kept for good. Public read.';

create table simcluster.orbit (
	day date not null,
	did text not null,
	followers integer not null,
	interactions_in integer not null,
	primary key (day, did)
);
comment on table simcluster.orbit is
	'Once a day, accounts outside the cluster that many members follow (at least the consumer''s ORBIT_MIN, 50 by default): how many members follow each, from the daily read of every member''s follows, and how many replies, quotes, reposts and likes members gave it in the 7 days before. Who is drawing near. Kept for good. Public read.';

create index orbit_did on simcluster.orbit (did, day);

create table simcluster.outages (
	id bigint generated always as identity primary key,
	started timestamptz not null,
	ended timestamptz not null,
	note text
);
comment on table simcluster.outages is
	'Stretches the stream could not replay (the consumer was away for longer than Jetstream keeps, about 36 hours). Activity samples are not taken across them. Public read.';

create table simcluster.coverage (
	since timestamptz primary key default now(),
	collections text[] not null
);
comment on table simcluster.coverage is
	'Which collections the consumer tracks, from when: a row each time the list changes (COLLECTIONS in its settings). app.bsky.* is every Bluesky record; any name ending in .* is every collection under it. Counts across a change are not comparable: adding an app adds its records to events, daily_records and what counts as active. Public read.';

create table simcluster.status (
	id boolean primary key default true check (id),
	cursor_us bigint,
	seen_us bigint,
	live_since timestamptz,
	heartbeat_at timestamptz,
	started_at timestamptz,
	version text,
	lanes integer,
	tracked integer,
	graph_read_at timestamptz,
	labels_cursor text,
	labels_read_at timestamptz,
	sampled_through timestamptz,
	rolled_through date,
	closeness_through date,
	pruned_at timestamptz
);
comment on table simcluster.status is
	'The consumer''s heartbeat and where it is. Readers should treat live numbers as stale when heartbeat_at is more than a few minutes old. Public read.';
comment on column simcluster.status.cursor_us is 'Jetstream time, in microseconds, up to which every lane''s events are stored: where the stream resumes.';
comment on column simcluster.status.seen_us is 'Jetstream time up to which the stream has caught up, counting quiet stretches: samples and roll-ups go no further.';
comment on column simcluster.status.live_since is 'The earliest moment the live stream covers. Activity samples start here.';
comment on column simcluster.status.graph_read_at is 'When the last full read of every account''s follows and blocks finished. Closeness waits for the first.';

insert into simcluster.status (id) values (true);

-- ——— Writing (service role) ———

-- One record from the consumer, as ingest() takes it.
create type simcluster.incoming as (
	at timestamptz,
	made timestamptz,
	actor text,
	collection text,
	rkey text,
	op text,
	kind text,
	subject text,
	quoted text,
	mentions text[],
	rev text,
	late boolean
);

create function simcluster.graph_kind(p_collection text)
returns text
language sql
immutable
set search_path = ''
as $$
	select case p_collection
		when 'app.bsky.graph.follow' then 'follow'
		when 'app.bsky.graph.block' then 'block'
	end;
$$;

-- A batch of records from the stream (or the backfill), in the order they
-- happened. Keeps the graph between tracked accounts up to date, says what
-- a delete was about where it can, and moves the cursor on.
create function simcluster.ingest(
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

-- The consumer's own state: started, lanes, how many accounts.
create function simcluster.report(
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

create function simcluster.note_outage(p_started timestamptz, p_ended timestamptz, p_note text default null)
returns void
language sql
set search_path = ''
as $$
	insert into simcluster.outages (started, ended, note)
	select p_started, p_ended, p_note
	where p_ended > p_started;
$$;

-- The accounts in the Map's saved graph, with their communities. Labels
-- are left alone: they come from the labeler (set_labels).
create function simcluster.seed_accounts(p_rows jsonb)
returns integer
language plpgsql
set search_path = ''
as $$
declare
	n integer;
begin
	insert into simcluster.accounts (did, handle, graph_label, community, subgroup, graph_index)
	select r.did, r.handle, r.graph_label, r.community, r.subgroup, r.graph_index
	from jsonb_to_recordset(p_rows) as r(
		did text, handle text, graph_label text, community text, subgroup text, graph_index integer
	)
	on conflict (did) do update
	set handle = coalesce(simcluster.accounts.handle, excluded.handle),
		graph_label = excluded.graph_label,
		community = excluded.community,
		subgroup = excluded.subgroup,
		graph_index = excluded.graph_index,
		updated_at = now();
	get diagnostics n = row_count;

	-- Accounts no longer in the file keep their history but lose their place.
	update simcluster.accounts a
	set community = null, subgroup = null, graph_index = null, graph_label = null, updated_at = now()
	where a.graph_index is not null
		and not exists (
			select 1 from jsonb_to_recordset(p_rows) as r(did text) where r.did = a.did
		);
	return n;
end;
$$;

-- Handles and hosts, as the consumer resolved them. A pds of '' forgets
-- the one stored (the account moved, and is looked up again when needed).
create function simcluster.refresh_accounts(p_rows jsonb)
returns integer
language plpgsql
set search_path = ''
as $$
declare
	n integer;
begin
	update simcluster.accounts a
	set handle = coalesce(r.handle, a.handle),
		pds = case when r.pds = '' then null else coalesce(r.pds, a.pds) end,
		updated_at = now()
	from jsonb_to_recordset(p_rows) as r(did text, handle text, pds text)
	where a.did = r.did;
	get diagnostics n = row_count;
	return n;
end;
$$;

-- Labels from the labeler: simcluster and simcluster-friends, as it gives
-- them (uri, val, neg, cts, exp). With p_full, p_labels is everything the
-- labeler has, so a label missing from it has been taken away.
create function simcluster.set_labels(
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

-- One account's follows and blocks of tracked accounts, as its PDS lists
-- them now (p_rows: kind, rkey, subject, made). Adds what the stream
-- missed; with p_complete, marks gone what the listing no longer has,
-- unless the stream saw it after the listing began (p_started).
create function simcluster.reconcile_graph(
	p_actor text,
	p_rows jsonb,
	p_started timestamptz,
	p_complete boolean default true,
	p_source text default 'reconcile',
	p_kinds text[] default array['follow', 'block']
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
	added integer := 0;
	removed integer := 0;
begin
	if p_source not in ('backfill', 'reconcile') then
		raise exception 'reconcile_graph: unknown source %', p_source;
	end if;

	insert into simcluster.graph_records (actor, kind, rkey, subject, made_at, seen_at)
	select p_actor, r.kind, r.rkey, r.subject, r.made, now()
	from jsonb_to_recordset(p_rows) as r(kind text, rkey text, subject text, made timestamptz)
	where r.kind in ('follow', 'block')
		and r.subject is distinct from p_actor
		and exists (select 1 from simcluster.accounts a where a.did = r.subject)
	on conflict (actor, kind, rkey) do nothing;
	get diagnostics added = row_count;

	-- Follows and blocks made in the last week that the stream never
	-- brought, as events (a live one already there wins).
	insert into simcluster.events (at, made_at, actor, collection, rkey, op, kind, subject, source)
	select r.made, r.made, p_actor,
		case r.kind when 'follow' then 'app.bsky.graph.follow' else 'app.bsky.graph.block' end,
		r.rkey, 'create', r.kind, r.subject, p_source
	from jsonb_to_recordset(p_rows) as r(kind text, rkey text, subject text, made timestamptz)
	where r.kind in ('follow', 'block')
		and r.made > now() - interval '7 days'
		and r.made <= now()
		and r.subject is distinct from p_actor
		and exists (select 1 from simcluster.accounts a where a.did = r.subject)
	on conflict (actor, collection, rkey, op, once) do nothing;

	if p_complete then
		with missing as (
			update simcluster.graph_records g
			set gone_at = now()
			where g.actor = p_actor
				and g.kind = any (p_kinds)
				and g.gone_at is null
				and g.subject is not null
				and g.seen_at < p_started
				and not exists (
					select 1
					from jsonb_to_recordset(p_rows) as r(kind text, rkey text)
					where r.kind = g.kind and r.rkey = g.rkey
				)
			returning g.actor, g.kind, g.rkey, g.subject
		)
		insert into simcluster.events (at, actor, collection, rkey, op, kind, subject, source)
		select now(), m.actor,
			case m.kind when 'follow' then 'app.bsky.graph.follow' else 'app.bsky.graph.block' end,
			m.rkey, 'delete',
			case m.kind when 'follow' then 'unfollow' else 'unblock' end,
			m.subject, 'reconcile'
		from missing m
		on conflict (actor, collection, rkey, op, once) do nothing;
		get diagnostics removed = row_count;

		if 'follow' = any (p_kinds) then
			update simcluster.accounts set graph_read_at = now() where did = p_actor;
		end if;
	end if;

	return jsonb_build_object('added', added, 'removed', removed);
end;
$$;

-- The end of a full read of every account's follows and blocks.
create function simcluster.graph_read(p_at timestamptz default now())
returns void
language sql
set search_path = ''
as $$
	update simcluster.status set graph_read_at = p_at where id;
$$;

-- Accounts outside the cluster that many members follow, from the daily
-- read (p_rows: did, followers).
create function simcluster.write_orbit(p_day date, p_rows jsonb, p_replace boolean default false)
returns integer
language plpgsql
set search_path = ''
as $$
declare
	n integer;
	day_start timestamptz := p_day::timestamp at time zone 'UTC';
begin
	-- The first chunk of a read replaces what an earlier read that day wrote.
	if p_replace then
		delete from simcluster.orbit where day = p_day;
	end if;
	insert into simcluster.orbit (day, did, followers, interactions_in)
	select p_day, r.did, r.followers, coalesce(i.n, 0)
	from jsonb_to_recordset(p_rows) as r(did text, followers integer)
	left join (
		select e.subject, count(*)::integer as n
		from simcluster.events e
		join simcluster.accounts a on a.did = e.actor and a.member
		where e.at >= day_start - interval '7 days' and e.at < day_start
			and e.subject is not null
			and e.kind in ('reply', 'quote', 'repost', 'like')
		group by e.subject
	) i on i.subject = r.did
	where not exists (select 1 from simcluster.accounts a where a.did = r.did)
	on conflict (day, did) do update
	set followers = excluded.followers, interactions_in = excluded.interactions_in;
	get diagnostics n = row_count;
	return n;
end;
$$;

-- ——— Reading ———

-- Every interaction from a tracked account, one row per account it touches:
-- a reply that quotes and mentions is a reply, a quote and mentions.
create view simcluster.interactions with (security_invoker = true) as
with edges as (
	select e.id, e.at, e.actor, e.subject, e.kind, e.source
	from simcluster.events e
	where e.subject is not null
		and e.kind in (
			'reply', 'quote', 'repost', 'like', 'follow', 'block', 'listitem',
			'unpost', 'unrepost', 'unlike', 'unfollow', 'unblock', 'unlistitem'
		)
	union all
	select e.id, e.at, e.actor, e.quoted, 'quote', e.source
	from simcluster.events e
	where e.quoted is not null
	union all
	select e.id, e.at, e.actor, m.did, 'mention', e.source
	from simcluster.events e
	cross join lateral unnest(e.mentions) as m(did)
	where e.mentions is not null
)
select
	x.id,
	x.at,
	x.actor,
	x.subject,
	x.kind,
	x.source,
	a.member as actor_member,
	a.label as actor_label,
	a.community as actor_community,
	coalesce(a.subgroup, a.community, '?') as actor_group,
	s.did is not null as subject_tracked,
	coalesce(s.member, false) as subject_member,
	s.label as subject_label,
	s.community as subject_community,
	case when s.did is null then 'outside' else coalesce(s.subgroup, s.community, '?') end as subject_group
from edges x
join simcluster.accounts a on a.did = x.actor
left join simcluster.accounts s on s.did = x.subject
where x.actor <> x.subject;
comment on view simcluster.interactions is
	'Every interaction by a tracked account, one row per account it touches, with both sides'' label, community and group (outside for accounts not tracked). Self-interactions are left out. As far back as events goes.';

-- What the live map draws: interactions between tracked accounts.
create view simcluster.flows with (security_invoker = true) as
select * from simcluster.interactions where subject_tracked;
comment on view simcluster.flows is
	'Interactions between tracked accounts: what the Map''s live layer replays. Seven days back, and further for follows and blocks.';

-- Members following, unfollowing, blocking and unblocking each other, for good.
create view simcluster.graph_changes with (security_invoker = true) as
select * from simcluster.interactions
where subject_tracked and kind in ('follow', 'unfollow', 'block', 'unblock');
comment on view simcluster.graph_changes is
	'Follows, unfollows, blocks and unblocks between tracked accounts. Kept for good (events keeps these rows past 7 days).';

-- daily_flows summed to communities (A, B, C), and to the whole cluster.
create view simcluster.daily_community_flows with (security_invoker = true) as
select f.day, f.kind,
	coalesce(substring(f.from_group from '^[A-Z]+'), f.from_group) as from_community,
	coalesce(substring(f.to_group from '^[A-Z]+'), f.to_group) as to_community,
	sum(f.n)::integer as n
from simcluster.daily_flows f
group by 1, 2, 3, 4;
comment on view simcluster.daily_community_flows is
	'daily_flows summed to communities: A1 and A2 count as A. actors cannot be summed across groups, so it is left out.';

create view simcluster.daily_cluster_flows with (security_invoker = true) as
select f.day, f.kind, (f.to_group <> 'outside') as inside, sum(f.n)::integer as n
from simcluster.daily_flows f
group by 1, 2, 3;
comment on view simcluster.daily_cluster_flows is
	'daily_flows for the whole cluster: interactions inside it and with accounts outside, per day and kind.';

create view simcluster.activity_groups with (security_invoker = true) as
select a.at, g.key as scope, (g.value ->> 0)::integer as active, (g.value ->> 1)::integer as members
from simcluster.activity a
cross join lateral jsonb_each(a.groups) as g;
comment on view simcluster.activity_groups is
	'activity, one row per sample and scope: label:simcluster, community:A, subgroup:A1 and so on.';

-- Who is active now: how many members made any record in the last
-- p_minutes, and a few of them at random. For the site's pulse. fresh is
-- false when the count may be too low: the consumer hasn't said anything for
-- three minutes, its stream hasn't brought a record from anyone for five, or
-- one of its lanes is more than an hour behind. The consumer can be up with
-- all or part of its stream stopped, so its heartbeat alone doesn't say. Over
-- nearly four days in December 2026 the longest the whole cluster went
-- without a record was 2 minutes 35 seconds, and one lane 48 minutes.
create function simcluster.pulse(p_minutes integer default 30, p_sample integer default 12)
returns jsonb
language sql
set search_path = ''
as $$
	with w as (
		select least(greatest(coalesce(p_minutes, 30), 1), 1440) as minutes,
			least(greatest(coalesce(p_sample, 12), 0), 50) as sample
	),
	recent as (
		select e.actor, max(e.at) as last_at
		from simcluster.events e, w
		where e.at > now() - make_interval(mins => w.minutes)
		group by e.actor
	),
	active as (
		select a.did, a.handle, a.label, a.community, a.subgroup, r.last_at
		from recent r
		join simcluster.accounts a on a.did = r.actor
		where a.member
	)
	select jsonb_build_object(
		'at', now(),
		'minutes', (select minutes from w),
		'active', (select count(*) from active),
		'members', (select count(*) from simcluster.accounts where member),
		'fresh', coalesce((
				select s.heartbeat_at > now() - interval '3 minutes'
					and to_timestamp(s.seen_us / 1000000.0) > now() - interval '1 hour'
				from simcluster.status s
			), false)
			and exists (
				select 1 from simcluster.events e
				where e.source = 'live' and e.at > now() - interval '5 minutes'
			),
		'communities', coalesce(
			(select jsonb_object_agg(c, n) from (
				select coalesce(community, '?') as c, count(*) as n from active group by 1
			) g),
			'{}'::jsonb
		),
		'sample', coalesce(
			(select jsonb_agg(jsonb_build_object(
				'did', x.did, 'handle', x.handle, 'community', x.community, 'subgroup', x.subgroup
			))
			from (select * from active order by random() limit (select sample from w)) x),
			'[]'::jsonb
		)
	);
$$;

-- ——— Keeping it up (service role, from the consumer's tick) ———

create function simcluster.sample_activity(p_at timestamptz, p_window interval default '30 minutes')
returns void
language sql
set search_path = ''
as $$
	with recent as (
		select distinct e.actor
		from simcluster.events e
		where e.at > p_at - p_window and e.at <= p_at
	),
	m as (
		select a.label, coalesce(a.community, '?') as community,
			coalesce(a.subgroup, a.community, '?') as subgroup,
			r.actor is not null as is_on
		from simcluster.accounts a
		left join recent r on r.actor = a.did
		where a.member
	),
	scoped as (
		select 'label:' || label as scope, is_on from m
		union all select 'community:' || community, is_on from m
		union all select 'subgroup:' || subgroup, is_on from m
	),
	groups as (
		select scope, count(*) filter (where is_on) as active, count(*) as members
		from scoped group by scope
	)
	insert into simcluster.activity (at, active, members, groups)
	select p_at,
		(select count(*) filter (where is_on) from m),
		(select count(*) from m),
		coalesce(
			(select jsonb_object_agg(scope, jsonb_build_array(active, members)) from groups),
			'{}'::jsonb
		)
	on conflict (at) do update
	set active = excluded.active, members = excluded.members, groups = excluded.groups;
$$;

create function simcluster.rollup_day(p_day date)
returns integer
language plpgsql
set search_path = ''
as $$
declare
	day_start timestamptz := p_day::timestamp at time zone 'UTC';
	day_end timestamptz := (p_day + 1)::timestamp at time zone 'UTC';
	n integer;
begin
	delete from simcluster.daily_flows where day = p_day;
	insert into simcluster.daily_flows (day, kind, from_group, to_group, n, actors)
	select p_day, i.kind, i.actor_group, i.subject_group, count(*), count(distinct i.actor)
	from simcluster.interactions i
	where i.at >= day_start and i.at < day_end
	group by i.kind, i.actor_group, i.subject_group;
	get diagnostics n = row_count;

	delete from simcluster.daily_records where day = p_day;
	insert into simcluster.daily_records (day, grp, collection, records, actors)
	select p_day, coalesce(a.subgroup, a.community, '?'), e.collection, count(*), count(distinct e.actor)
	from simcluster.events e
	join simcluster.accounts a on a.did = e.actor
	where e.at >= day_start and e.at < day_end
	group by 2, 3;

	return n;
end;
$$;

-- How close each account sits to the cluster, for one day. The graph is read
-- as it stood when the day began, so a day that was missed can still be
-- counted (closeness_tick). The first day there is takes it as it stands,
-- since it has only just been read. Who is a member is always as it is now.
--
-- Each pair of accounts is put in one row before anything is counted. Joining
-- the follows to themselves would find the mutuals too, but Postgres doesn't
-- know how many rows a CTE holds. It guessed one, compared every mutual follow
-- with every member, and by 28 December 2026 that took longer than the Data
-- API allows. work_mem is what one day's pairs need to stay off the disk.
create function simcluster.snapshot_closeness(p_day date)
returns integer
language plpgsql
set search_path = ''
set work_mem = '32MB'
as $$
declare
	day_start timestamptz := p_day::timestamp at time zone 'UTC';
	stood_at timestamptz := now();
	n integer;
begin
	if exists (select 1 from simcluster.closeness c where c.day < p_day) then
		stood_at := day_start;
	end if;

	insert into simcluster.closeness (
		day, did, member, following, followers, mutuals, blocking, blocked_by,
		interactions_out, interactions_in, records
	)
	with edges as (
		select g.kind, g.actor, g.subject
		from simcluster.graph_records g
		where g.seen_at <= stood_at and (g.gone_at is null or g.gone_at > stood_at)
			and g.subject is not null and g.actor <> g.subject
	),
	pairs as (
		select e.did, e.other,
			bool_or(e.kind = 'follow' and e.outward) as follows,
			bool_or(e.kind = 'follow' and not e.outward) as followed,
			bool_or(e.kind = 'block' and e.outward) as blocks,
			bool_or(e.kind = 'block' and not e.outward) as blocked
		from (
			select actor as did, subject as other, kind, true as outward from edges
			union all
			select subject, actor, kind, false from edges
		) e
		group by e.did, e.other
	),
	near as (
		select p.did,
			count(*) filter (where p.follows) as following,
			count(*) filter (where p.followed) as followers,
			count(*) filter (where p.follows and p.followed) as mutuals,
			count(*) filter (where p.blocks) as blocking,
			count(*) filter (where p.blocked) as blocked_by
		from pairs p
		join simcluster.accounts m on m.did = p.other and m.member
		group by p.did
	),
	week as (
		select x.did,
			count(*) filter (where x.gave) as given,
			count(*) filter (where not x.gave) as got
		from simcluster.interactions i
		cross join lateral (values
			(i.actor, true, i.subject_member),
			(i.subject, false, i.actor_member and i.subject_tracked)
		) as x(did, gave, counts)
		where i.at >= day_start - interval '7 days' and i.at < day_start
			and i.kind in ('reply', 'quote', 'mention', 'repost', 'like')
			and x.counts
		group by x.did
	),
	made as (
		select e.actor as did, count(*) as n
		from simcluster.events e
		where e.at >= day_start - interval '7 days' and e.at < day_start
		group by e.actor
	)
	select p_day, a.did, a.member,
		coalesce(near.following, 0), coalesce(near.followers, 0), coalesce(near.mutuals, 0),
		coalesce(near.blocking, 0), coalesce(near.blocked_by, 0),
		coalesce(week.given, 0), coalesce(week.got, 0), coalesce(made.n, 0)
	from simcluster.accounts a
	left join near on near.did = a.did
	left join week on week.did = a.did
	left join made on made.did = a.did
	where a.added_at <= stood_at
	on conflict (day, did) do update
	set member = excluded.member, following = excluded.following, followers = excluded.followers,
		mutuals = excluded.mutuals, blocking = excluded.blocking, blocked_by = excluded.blocked_by,
		interactions_out = excluded.interactions_out, interactions_in = excluded.interactions_in,
		records = excluded.records;
	get diagnostics n = row_count;
	return n;
end;
$$;

-- Lets old events go, and records of follows and blocks long undone: at most
-- 50,000 events a call, with "more" true when there may be others, so that a
-- backlog goes over several calls.
create function simcluster.prune(p_keep interval default '7 days')
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
	most constant integer := 50000;
	rolled date;
	counted date;
	cutoff timestamptz;
	events_gone integer := 0;
	graph_gone integer := 0;
begin
	select rolled_through, closeness_through into rolled, counted from simcluster.status;
	if rolled is null then
		return jsonb_build_object('events', 0, 'graph', 0, 'waiting', 'nothing rolled up yet');
	end if;
	-- Never before a day has been rolled up.
	cutoff := least(now() - p_keep, (rolled + 1)::timestamp at time zone 'UTC');
	-- Nor while closeness has a day to count that needs them, since each reads
	-- the 7 days before it. A week longer at most (closeness_tick goes back no
	-- further), so that the table can't grow for ever.
	if counted is not null then
		cutoff := least(cutoff, greatest(
			(counted - 6)::timestamp at time zone 'UTC',
			now() - p_keep - interval '7 days'
		));
	end if;

	delete from simcluster.events e
	using (
		select o.id
		from simcluster.events o
		where o.at < cutoff
			and not (
				o.kind in ('follow', 'unfollow', 'block', 'unblock')
				and exists (select 1 from simcluster.accounts a where a.did = o.subject)
			)
		order by o.at
		limit most
	) old
	where e.id = old.id;
	get diagnostics events_gone = row_count;

	delete from simcluster.graph_records
	where gone_at is not null
		and ((subject is null and gone_at < now() - interval '2 days') or gone_at < now() - interval '30 days');
	get diagnostics graph_gone = row_count;

	-- Done until the next hour, unless there may be more.
	if events_gone < most then
		update simcluster.status set pruned_at = now() where id;
	end if;
	return jsonb_build_object('events', events_gone, 'graph', graph_gone, 'more', events_gone = most);
end;
$$;

-- Everything that has to happen on a clock but closeness (closeness_tick),
-- done up to where the stream has caught up (p_seen, microseconds of Jetstream
-- time). Safe to call as often as wanted: the consumer calls it every minute.
-- Each call does at most a day of samples and three days of roll-ups, and
-- begins nothing new after 2 seconds, so catching up after a long gap takes a
-- few calls rather than one long one.
create function simcluster.tick(p_seen bigint default null, p_now timestamptz default now())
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
	pruned jsonb;
	-- No new piece of work is begun after this. ingest() waits for the status
	-- row while this runs, and the Data API stops it after a few seconds, which
	-- would undo all of it. What is left is for the next minute's call.
	enough timestamptz := clock_timestamp() + interval '2 seconds';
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
	while mark <= caught and sampled + skipped < 288 and clock_timestamp() < enough loop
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
	while d is not null and d < (caught at time zone 'UTC')::date and rolled < 3
		and clock_timestamp() < enough loop
		perform simcluster.rollup_day(d);
		update simcluster.status set rolled_through = d where id;
		rolled := rolled + 1;
		d := d + 1;
	end loop;

	-- Old events, hourly, and each minute while there are more to go.
	if (s.pruned_at is null or s.pruned_at < p_now - interval '1 hour')
		and clock_timestamp() < enough then
		pruned := simcluster.prune();
	end if;

	return jsonb_build_object(
		'caught_up', caught,
		'sampled', sampled,
		'skipped', skipped,
		'rolled', rolled,
		'pruned', pruned
	);
end;
$$;

-- Closeness, a day at a time: the first day not counted yet, once the graph
-- has been read in full. Apart from tick() because it reads a week of
-- everything. Were it to fail there, the samples, the roll-ups and the pruning
-- of that call would be undone with it, as they were from 28 to 31 December
-- 2026. Here it holds up nothing, and a day missed is counted later, up to six
-- days back, which is as far as prune() keeps what it needs.
--
-- The Data API gives a function that sets statement_timeout that long, in
-- place of the 8 seconds it gives the rest.
create function simcluster.closeness_tick(p_now timestamptz default now())
returns jsonb
language plpgsql
set search_path = ''
set statement_timeout = '50s'
as $$
declare
	s simcluster.status;
	today date;
	d date;
	n integer;
begin
	select * into s from simcluster.status;
	if s.graph_read_at is null or s.seen_us is null or s.live_since is null then
		return jsonb_build_object('waiting', 'no full read of the graph yet');
	end if;
	today := (least(p_now, to_timestamp(s.seen_us / 1000000.0)) at time zone 'UTC')::date;
	d := case when s.closeness_through is null then today
		else greatest(s.closeness_through + 1, today - 6) end;
	if d > today then
		return jsonb_build_object('left', 0);
	end if;

	n := simcluster.snapshot_closeness(d);
	update simcluster.status set closeness_through = d where id;
	return jsonb_build_object('day', d, 'accounts', n, 'left', today - d);
end;
$$;

-- ——— Who may do what ———

alter table simcluster.accounts enable row level security;
alter table simcluster.membership enable row level security;
alter table simcluster.events enable row level security;
alter table simcluster.graph_records enable row level security;
alter table simcluster.activity enable row level security;
alter table simcluster.daily_flows enable row level security;
alter table simcluster.daily_records enable row level security;
alter table simcluster.closeness enable row level security;
alter table simcluster.orbit enable row level security;
alter table simcluster.outages enable row level security;
alter table simcluster.status enable row level security;
alter table simcluster.coverage enable row level security;

create policy "public read" on simcluster.accounts for select to anon, authenticated using (true);
create policy "public read" on simcluster.membership for select to anon, authenticated using (true);
create policy "public read" on simcluster.events for select to anon, authenticated using (true);
create policy "public read" on simcluster.graph_records for select to anon, authenticated using (true);
create policy "public read" on simcluster.activity for select to anon, authenticated using (true);
create policy "public read" on simcluster.daily_flows for select to anon, authenticated using (true);
create policy "public read" on simcluster.daily_records for select to anon, authenticated using (true);
create policy "public read" on simcluster.closeness for select to anon, authenticated using (true);
create policy "public read" on simcluster.orbit for select to anon, authenticated using (true);
create policy "public read" on simcluster.outages for select to anon, authenticated using (true);
create policy "public read" on simcluster.status for select to anon, authenticated using (true);
create policy "public read" on simcluster.coverage for select to anon, authenticated using (true);

grant usage on schema simcluster to anon, authenticated, service_role;

-- Reading: everyone. Writing: the service role only (the consumer).
grant select on all tables in schema simcluster to anon, authenticated;
grant select, insert, update, delete on all tables in schema simcluster to service_role;
grant usage, select on all sequences in schema simcluster to service_role;

revoke all on all functions in schema simcluster from public;
grant execute on function simcluster.pulse(integer, integer) to anon, authenticated, service_role;
grant execute on function simcluster.graph_kind(text) to anon, authenticated, service_role;
grant execute on function simcluster.ingest(jsonb, bigint, bigint, jsonb, text) to service_role;
grant execute on function simcluster.report(text, integer, integer, boolean, text[]) to service_role;
grant execute on function simcluster.note_outage(timestamptz, timestamptz, text) to service_role;
grant execute on function simcluster.seed_accounts(jsonb) to service_role;
grant execute on function simcluster.refresh_accounts(jsonb) to service_role;
grant execute on function simcluster.set_labels(jsonb, text, boolean) to service_role;
grant execute on function simcluster.reconcile_graph(text, jsonb, timestamptz, boolean, text, text[]) to service_role;
grant execute on function simcluster.graph_read(timestamptz) to service_role;
grant execute on function simcluster.write_orbit(date, jsonb, boolean) to service_role;
grant execute on function simcluster.sample_activity(timestamptz, interval) to service_role;
grant execute on function simcluster.rollup_day(date) to service_role;
grant execute on function simcluster.snapshot_closeness(date) to service_role;
grant execute on function simcluster.prune(interval) to service_role;
grant execute on function simcluster.tick(bigint, timestamptz) to service_role;
grant execute on function simcluster.closeness_tick(timestamptz) to service_role;

commit;
