-- For a schema made from 001_simcluster.sql before 1 January 2027. 001 now has
-- the same change, so a schema made since doesn't need this; running it there
-- changes nothing. Run it before the consumer that calls closeness_tick()
-- starts.
--
-- From 28 December 2026 every tick() failed. The day's closeness took longer
-- than the 8 seconds the Data API gives a call, and since it was one of the
-- things tick() did, the activity samples, the daily roll-ups and the pruning
-- of each call were undone with it. Each try also held the status row for those
-- 8 seconds, so ingest() waited most of them, every minute.
--
-- What changes:
--
--   snapshot_closeness() counts the same things without the join that was slow.
--   On the site's own project, for 31 December, reading them took 2.2 seconds
--   where it had taken 17.8. It can also count a day that was missed.
--   closeness_tick() is new. It takes the day's closeness on its own, with a
--   longer time to do it in, and goes back for days that were missed.
--   tick() no longer takes closeness, and begins nothing new after 2 seconds,
--   so a backlog goes over several calls.
--   prune() keeps the events a missed day of closeness still needs, and lets
--   go of 50,000 at most a call.
--
-- Nothing is counted when this goes in: the consumer catches up from there, a
-- few minutes of ticks for the samples and a minute for each day of closeness.
-- create or replace keeps the functions' owners and grants.

begin;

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
create or replace function simcluster.snapshot_closeness(p_day date)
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
create or replace function simcluster.prune(p_keep interval default '7 days')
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
create or replace function simcluster.closeness_tick(p_now timestamptz default now())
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

revoke all on function simcluster.closeness_tick(timestamptz) from public;
grant execute on function simcluster.closeness_tick(timestamptz) to service_role;

commit;
