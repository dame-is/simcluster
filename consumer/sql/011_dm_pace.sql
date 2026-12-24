-- Bluesky messages by what they are about, with a most there is in a day. They
-- are there to keep someone up to date with what is going on, and not to tell
-- them as it happens, which is what a push does. docs/messages.md, "What
-- someone sees", says how it reads.
--
-- Run once, after 010_news_counts.sql, in the SQL editor or with the Supabase
-- MCP's apply_migration. It adds one column and no function, and replaces
-- three functions of 007's and 010's. The site and the consumer from before it
-- go on working with it in place, and those from after it without it. Pushes
-- go as often as they did.
--
-- Until now someone could have a message every ten minutes about themselves,
-- one an hour about the rooms they picked, and one at once for each call to
-- the chat. Now it goes by what there is to say:
--
--   about them     mentions, calls, replies and comments. Half an hour after the
--                  first of it, three hours at least after the last message that
--                  counts, and three of those in any 24 hours. What is over that
--                  waits for the next.
--   the rooms      everything in the rooms they picked goes along with whatever
--                  message there is. When there has been none for a day, it has
--                  one of its own, which counts as well, once the first of it is
--                  half a day old.
--   announcements  at once, and a digest at its time. Neither counts, and neither
--                  waits for anything.
--   reports        ten minutes after the first of them. They don't count.
--
-- Any message takes all there is with it. So a mention goes along with an
-- announcement, and that message still doesn't count, since it was going anyway.
--
-- And nobody is told of what they have been on the site to see: a mention goes
-- the way of what is new in the rooms once they are here.
--
-- To change the numbers, replace dm_take with others where it declares them. The
-- site and the first message say "three a day":
-- src/lib/dm/MessageSettings.svelte and consumer/lib/dm/words.ts.
--
-- It also puts right who is told of what. Turning notifications on ticked
-- mentions and neither replies nor comments, and all three were meant. Whoever
-- has exactly what was ticked for them then, by message or on a device, has the
-- three from here on. Whoever has chosen anything else keeps it.

begin;

alter table simcluster.dm_people add column counted timestamptz[] not null default '{}';
comment on column simcluster.dm_people.counted is 'When the messages went that count toward the most there is in a day, for the last day.';
comment on column simcluster.dm_people.sent_at is 'When news last went to them, of any kind.';
comment on column simcluster.dm_queue.due_at is 'From when news was sent within minutes. Nothing goes by it since 011_dm_pace.sql: dm_take goes by created_at.';
comment on table simcluster.dm_queue is
	'News waiting to go to the people in dm_people: something about them in the rooms ({why, room, path}, never the words or whose they are), an announcement ({text, link}), or a digest ({every, rooms, about}). Rooms with something new wait in room_news. Taken, and so deleted, as it is sent; let go after two days, or six hours for an announcement or a digest. Not public.';
comment on column simcluster.room_news.told_at is 'When they were last told, so that it isn''t more than once an hour on a device, twice for one digest, or in a message of its own within a day of the last that had it. The row goes after that, with nothing new.';

-- What was ticked for a member who turned them on, with or without reports.
update simcluster.dm_people set kinds = array_replace(kinds, 'mentions', 'rooms')
where kinds @> array['mentions', 'announcements', 'digest:weekly']
	and kinds <@ array['mentions', 'announcements', 'digest:weekly', 'reports'];
update simcluster.push_subscriptions set kinds = array_replace(kinds, 'mentions', 'rooms')
where kinds @> array['mentions', 'announcements', 'digest:weekly']
	and kinds <@ array['mentions', 'announcements', 'digest:weekly', 'reports'];

-- 007's, dropping what is about them as well, now that it waits long enough to
-- be seen. Not a report, which is in the back room, nor what came in the last
-- minute: their browser may not have read it yet when it says that they are going.
create or replace function simcluster.room_news_seen(p_did text)
returns void
language plpgsql
volatile
set search_path = ''
as $$
begin
	update simcluster.room_news set rooms = '{}', about = '{}', since = null where did = p_did and since is not null;
	delete from simcluster.dm_queue
	where did = p_did
		and (kind = 'news' or (
			kind = 'rooms' and item ->> 'why' is distinct from 'report'
				and created_at < now() - interval '1 minute'
		));
end;
$$;

-- 010's, but that everything in a room by message is left for dm_take, and is
-- kept for three days where a device's is let go after six hours.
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
			when n.via = 'dm' then interval '3 days'
			else interval '6 hours'
		end
		or (n.since is null and coalesce(n.told_at < p_now
			- case when n.via = 'dm' and n.every = 'hour' then interval '1 day' else interval '1 hour' end, true));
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

-- 010's, going by what each thing is.
create or replace function simcluster.dm_take(p_limit integer default 20)
returns jsonb
language plpgsql
volatile
set search_path = ''
as $$
declare
	-- The most messages that count, in any 24 hours, and the least there is between two of them.
	most constant integer := 3;
	apart constant interval := '3 hours';
	-- How long the first thing about someone waits for what comes after it, and the first report.
	about_waits constant interval := '30 minutes';
	report_waits constant interval := '10 minutes';
	-- When the rooms have a message of their own: how old the first of it is, and how long since they were told of any.
	rooms_wait constant interval := '12 hours';
	rooms_apart constant interval := '1 day';
	out jsonb;
begin
	delete from simcluster.dm_queue
	where created_at < now() - case kind when 'rooms' then interval '2 days' else interval '6 hours' end;
	insert into simcluster.dm_queue (did, kind, item)
	select n.did, 'news', jsonb_build_object('every', n.every, 'rooms', to_jsonb(n.rooms), 'about', n.about)
	from simcluster.room_news_take('dm') as n;
	with waiting as (
		select p.did,
			-- Something that goes whatever else has gone.
			exists (
				select 1 from simcluster.dm_queue as q
				where q.did = p.did and (
					q.kind = 'announcements'
					or q.item ? 'every'
					or (q.item ->> 'why' = 'report' and q.created_at <= now() - report_waits)
				)
			) as anyway,
			-- Something that counts, with room for it.
			(select count(*) < most and coalesce(max(c.at) <= now() - apart, true)
				from unnest(p.counted) as c (at) where c.at > now() - interval '1 day')
			and (
				exists (
					select 1 from simcluster.dm_queue as q
					where q.did = p.did and q.kind = 'rooms' and q.item ->> 'why' <> 'report'
						and q.created_at <= now() - about_waits
				)
				or exists (
					select 1 from simcluster.room_news as n, unnest(n.rooms) as x (room)
					where n.did = p.did and n.via = 'dm' and n.every = 'hour'
						and n.since <= now() - rooms_wait
						and coalesce(n.told_at <= now() - rooms_apart, true)
						and 'room:' || x.room = any (p.kinds)
				)
			) as counts
		from simcluster.dm_people as p
		where p.standing = 'ok'
	),
	ready as (
		select p.did, p.convo, p.said_at, p.kinds, w.anyway from waiting as w
		join simcluster.dm_people as p on p.did = w.did
		where w.anyway or w.counts
		order by p.sent_at nulls first
		limit p_limit
		for update of p skip locked
	),
	queued as (
		delete from simcluster.dm_queue as q using ready as r
		where q.did = r.did
		returning q.id, q.did, q.kind, q.item
	),
	fresh as (
		select n.did, n.about, array(
			select x.room from unnest(n.rooms) as x (room)
			where 'room:' || x.room = any (r.kinds)
			order by x.room
		) as rooms
		from simcluster.room_news as n
		join ready as r on r.did = n.did
		where n.via = 'dm' and n.every = 'hour' and n.since is not null
	),
	cleared as (
		update simcluster.room_news as n
		set rooms = '{}', about = '{}', since = null,
			told_at = case when cardinality(f.rooms) > 0 then now() else n.told_at end
		from fresh as f
		where n.did = f.did and n.via = 'dm' and n.every = 'hour'
	),
	taken as (
		select q.did, q.id, q.item || jsonb_build_object('kind', q.kind) as item from queued as q
		union all
		-- What is counted of a room they no longer want goes with it.
		select f.did, null, jsonb_build_object('kind', 'news', 'rooms', to_jsonb(f.rooms)) || coalesce((
			select jsonb_build_object('about', jsonb_object_agg(a.key, a.value)) from jsonb_each(f.about) as a
			where split_part(a.key, ':', 1) = any (f.rooms)
			having count(*) > 0
		), '{}')
		from fresh as f
		where cardinality(f.rooms) > 0
	),
	marked as (
		update simcluster.dm_people as p
		set sent_at = now(),
			counted = array(select c.at from unnest(p.counted) as c (at) where c.at > now() - interval '1 day' order by c.at)
				|| case when r.anyway then '{}'::timestamptz[] else array[now()] end
		from ready as r where p.did = r.did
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
