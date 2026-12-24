-- Fewer Bluesky messages, with more in each. They are there to keep someone up
-- to date with what is going on, and not to tell them as it happens, which is
-- what a push does. docs/messages.md, "What someone sees", says how it reads.
--
-- Run once, after 010_news_counts.sql, in the SQL editor or with the Supabase
-- MCP's apply_migration. It adds no table and no function: it replaces two of
-- 010's. The site and the consumer from before it go on working with it in
-- place, and those from after it without it. Pushes stay as they are.
--
-- Until now someone could have a message every ten minutes about themselves,
-- one an hour about the rooms they picked, and one at once for each call to
-- the chat. Now, whatever it is about:
--
--   * eight hours at least between one message and the next, so three a day at
--     most;
--   * the first thing waits an hour, so that what follows it goes in the same
--     message. A digest has its own time, and takes the rest with it.
--
-- To change either, replace dm_take with other numbers in `apart` and `gather`.
-- What is let go after a day, here and in room_news_take, has to stay longer
-- than the two together. The site and the first message say "three a day":
-- src/lib/dm/MessageSettings.svelte and consumer/lib/dm/words.ts.

begin;

comment on column simcluster.dm_people.sent_at is 'When news last went to them, so that the next is eight hours after it at least.';
comment on column simcluster.dm_queue.due_at is 'From when news was sent within minutes. Nothing goes by it since 011_dm_pace.sql: dm_take goes by created_at.';
comment on table simcluster.dm_queue is
	'News waiting to go to the people in dm_people: something about them in the rooms ({why, room, path}, never the words or whose they are), an announcement ({text, link}), or a digest ({every, rooms, about}). Rooms with something new wait in room_news. Taken, and so deleted, as it is sent; let go after a day. Not public.';
comment on column simcluster.room_news.told_at is 'When they were last told, so that it isn''t more than once an hour on a device, or twice for one digest. The row goes an hour after, with nothing new. Everything in a room by message goes by dm_people.sent_at instead.';

-- 010's, but that everything in a room by message is left for dm_take, and is
-- kept for a day where a device's is let go after six hours.
create or replace function simcluster.room_news_take(
	p_via text,
	p_limit integer default 100,
	p_now timestamptz default now()
)
returns table (did text, every text, rooms text[], about jsonb)
language plpgsql
volatile
set search_path = ''
as $$
begin
	delete from simcluster.room_news as n
	where n.since < p_now - case
			when n.every <> 'hour' then interval '35 days'
			when n.via = 'dm' then interval '1 day'
			else interval '6 hours'
		end
		or (n.since is null and coalesce(n.told_at < p_now - interval '1 hour', true));
	return query
	with ready as (
		select n.did, n.every, n.rooms, n.about from simcluster.room_news as n
		where n.via = p_via
			and case n.every
				when 'hour' then p_via = 'push'
					and n.since <= p_now - interval '15 minutes'
					and coalesce(n.told_at <= p_now - interval '1 hour', true)
				else simcluster.digest_time(n.every, p_now) > p_now - interval '3 hours'
					and n.since <= simcluster.digest_time(n.every, p_now)
						- case n.every when 'day' then interval '12 hours' else interval '1 day' end
			end
		order by n.since
		limit p_limit
		for update skip locked
	),
	cleared as (
		update simcluster.room_news as n set rooms = '{}', about = '{}', since = null, told_at = p_now
		from ready as r
		where n.did = r.did and n.via = p_via and n.every = r.every
	),
	wants as (
		select d.did, d.kinds from simcluster.dm_people as d where p_via = 'dm' and d.standing = 'ok'
		union all
		select s.did, s.kinds from simcluster.push_subscriptions as s where p_via = 'push' and s.did is not null
	),
	still as (
		select r.did, r.every, r.about, array(
			select x.room from unnest(r.rooms) as x (room)
			where r.every <> 'hour'
				or exists (select 1 from wants as w where w.did = r.did and 'room:' || x.room = any (w.kinds))
			order by x.room
		) as rooms
		from ready as r
		where r.every = 'hour'
			or exists (select 1 from wants as w where w.did = r.did and simcluster.digest_every(w.kinds) = r.every)
	),
	-- What is counted of a room they no longer want goes with it.
	said as (
		select s.did, s.every, s.rooms, case when s.every <> 'hour' then s.about else coalesce((
			select jsonb_object_agg(c.key, c.value) from jsonb_each(s.about) as c
			where split_part(c.key, ':', 1) = any (s.rooms)
		), '{}') end as about
		from still as s
	)
	select s.did, s.every, s.rooms, s.about from said as s
	where cardinality(s.rooms) > 0 or s.about <> '{}';
end;
$$;

-- 010's, at the slower pace, with everything new in the rooms someone picked
-- counted up to the moment their message goes.
create or replace function simcluster.dm_take(p_limit integer default 20)
returns jsonb
language plpgsql
volatile
set search_path = ''
as $$
declare
	-- The least there is between two messages to someone.
	apart constant interval := '8 hours';
	-- How long the first thing waits for what comes after it.
	gather constant interval := '1 hour';
	out jsonb;
begin
	delete from simcluster.dm_queue where created_at < now() - interval '1 day';
	insert into simcluster.dm_queue (did, kind, item)
	select n.did, 'news', jsonb_build_object('every', n.every, 'rooms', to_jsonb(n.rooms), 'about', n.about)
	from simcluster.room_news_take('dm') as n;
	with ready as (
		select p.did, p.convo, p.said_at, p.kinds from simcluster.dm_people as p
		where p.standing = 'ok'
			and coalesce(p.sent_at <= now() - apart, true)
			and (
				exists (
					select 1 from simcluster.dm_queue as q
					where q.did = p.did and (q.created_at <= now() - gather or q.item ? 'every')
				)
				or exists (
					select 1 from simcluster.room_news as n, unnest(n.rooms) as x (room)
					where n.did = p.did and n.via = 'dm' and n.every = 'hour'
						and n.since <= now() - gather and 'room:' || x.room = any (p.kinds)
				)
			)
		order by p.sent_at nulls first
		limit p_limit
		for update of p skip locked
	),
	queued as (
		delete from simcluster.dm_queue as q using ready as r
		where q.did = r.did
		returning q.id, q.did, q.kind, q.item
	),
	counted as (
		delete from simcluster.room_news as n using ready as r
		where n.did = r.did and n.via = 'dm' and n.every = 'hour'
		returning n.did, n.about, array(
			select x.room from unnest(n.rooms) as x (room)
			where 'room:' || x.room = any (r.kinds)
			order by x.room
		) as rooms
	),
	taken as (
		select q.did, q.id, q.item || jsonb_build_object('kind', q.kind) as item from queued as q
		union all
		-- What is counted of a room they no longer want goes with it.
		select c.did, null, jsonb_build_object('kind', 'news', 'rooms', to_jsonb(c.rooms)) || coalesce((
			select jsonb_build_object('about', jsonb_object_agg(a.key, a.value)) from jsonb_each(c.about) as a
			where split_part(a.key, ':', 1) = any (c.rooms)
			having count(*) > 0
		), '{}')
		from counted as c
		where cardinality(c.rooms) > 0
	),
	marked as (
		update simcluster.dm_people as p set sent_at = now() from ready as r where p.did = r.did
	)
	select coalesce(jsonb_agg(jsonb_build_object(
		'did', r.did, 'convo', r.convo, 'said_at', r.said_at,
		'items', (select jsonb_agg(t.item order by t.id nulls last) from taken as t where t.did = r.did)
	)), '[]'::jsonb) into out
	from ready as r;
	return out;
end;
$$;

-- A function that is replaced keeps who may call it, so there is nothing to grant.

commit;
