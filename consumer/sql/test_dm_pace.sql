-- Checks 011_dm_pace.sql against a local Postgres, on a fresh database with 001,
-- 004 and 006 to 010 loaded. Not for Supabase. test_push.sql passes with 011
-- loaded as well. The other five stop at their first message, since they check
-- that it goes at the pace before this one.
--
--   createdb sc_pace
--   psql -d sc_pace -f consumer/sql/roles.sql
--   psql -v ON_ERROR_STOP=1 -d sc_pace -f consumer/sql/001_simcluster.sql \
--     -f consumer/sql/004_push.sql -f consumer/sql/006_dm.sql \
--     -f consumer/sql/007_notice_kinds.sql -f consumer/sql/008_reports.sql \
--     -f consumer/sql/009_seen_there.sql -f consumer/sql/010_news_counts.sql \
--     -f consumer/sql/011_dm_pace.sql -f consumer/sql/test_dm_pace.sql

\set QUIET on
\o /dev/null
set client_min_messages = warning;

create or replace function pg_temp.eq(got anyelement, want anyelement, what text)
returns void language plpgsql as $$
begin
	if got is distinct from want then
		raise exception 'FAIL %: got %, want %', what, got, want;
	end if;
end;
$$;

-- What a writer's browser hands over: something about Bo, or something new in a room.
create or replace function pg_temp.about_bo(p_rkey text, p_why text default 'mention', p_room text default 'chat')
returns jsonb language sql as $$
	select simcluster.push_relay_claim('did:plc:ada', jsonb_build_array(jsonb_build_object(
		'ref', 'did:plc:ada/' || p_rkey, 'to', 'did:plc:bo', 'why', p_why, 'room', p_room,
		'path', case p_why when 'report' then '/backroom' else '/' || p_room end)));
$$;
create or replace function pg_temp.news(p_room text, p_what text)
returns jsonb language sql as $$
	select simcluster.push_relay_claim('did:plc:ada', jsonb_build_array(jsonb_build_object(
		'why', 'news', 'room', p_room, 'what', p_what)));
$$;
-- Time going by, for everything that is waiting and for what they were last told.
create or replace function pg_temp.pass(p_time interval)
returns void language plpgsql as $$
begin
	update simcluster.dm_queue set created_at = created_at - p_time, due_at = due_at - p_time where did is not null;
	update simcluster.room_news set since = since - p_time, told_at = told_at - p_time where did is not null;
	update simcluster.push_sent set at = at - p_time where key is not null;
	update simcluster.dm_people set sent_at = sent_at - p_time,
		counted = array(select c.at - p_time from unnest(counted) as c (at)) where did is not null;
end;
$$;
-- What the one message there is holds, by what each thing is; null when none goes.
create or replace function pg_temp.goes()
returns text[] language sql as $$
	select array_agg(coalesce(i ->> 'why', i ->> 'every', i ->> 'kind') order by ord)
	from jsonb_array_elements(simcluster.dm_take(10) -> 0 -> 'items') with ordinality as x (i, ord);
$$;
-- How many have counted lately.
create or replace function pg_temp.counted()
returns integer language sql as $$
	select cardinality(counted) from simcluster.dm_people where did = 'did:plc:bo';
$$;
-- Bo from the start, with these.
create or replace function pg_temp.bo(variadic p_kinds text[])
returns void language plpgsql as $$
begin
	perform simcluster.dm_choose('did:plc:bo', '{}');
	perform simcluster.dm_choose('did:plc:bo', p_kinds);
	perform simcluster.dm_stands('did:plc:bo', 'ok', 'convo1');
	delete from simcluster.push_sent where key is not null;
end;
$$;

set role service_role;

-- ——— About them: half an hour, then three hours apart, three a day ———

select pg_temp.bo('rooms', 'announcements');
select pg_temp.eq(pg_temp.goes(), null::text[], 'nothing with nothing waiting');
select pg_temp.about_bo('3lbcdefghij2a');
select pg_temp.pass('29 minutes');
select pg_temp.eq(pg_temp.goes(), null::text[], 'not within half an hour');
select pg_temp.about_bo('3lbcdefghij2b', 'comment', 'polls');
select pg_temp.pass('1 minute');
select simcluster.dm_take(10) as took \gset
select pg_temp.eq(:'took'::jsonb, '[{"did": "did:plc:bo", "convo": "convo1", "said_at": null, "items": [
	{"kind": "rooms", "why": "mention", "room": "chat", "path": "/chat"},
	{"kind": "rooms", "why": "comment", "room": "polls", "path": "/polls"}
]}]'::jsonb, 'then one message, with what came after');
select pg_temp.eq(pg_temp.counted(), 1, 'which counts');
select pg_temp.eq((select count(*) from simcluster.dm_queue), 0::bigint, 'and nothing is left behind');

select pg_temp.about_bo('3lbcdefghij2c', 'call');
select pg_temp.pass('2 hours 59 minutes');
select pg_temp.eq(pg_temp.goes(), null::text[], 'a call waits its three hours like the rest');
select pg_temp.pass('1 minute');
select pg_temp.eq(pg_temp.goes(), array['call'], 'then it goes');
select pg_temp.about_bo('3lbcdefghij2d', 'reply');
select pg_temp.pass('3 hours');
select pg_temp.eq(pg_temp.goes(), array['reply'], 'and a third');
select pg_temp.eq(pg_temp.counted(), 3, 'which is all there are in a day');
select pg_temp.about_bo('3lbcdefghij2e');
select pg_temp.pass('17 hours 59 minutes');
select pg_temp.eq(pg_temp.goes(), null::text[], 'so a fourth waits');
select pg_temp.about_bo('3lbcdefghij2f', 'reply');
select pg_temp.pass('1 minute');
select pg_temp.eq(pg_temp.goes(), array['mention', 'reply'], 'until a day after the first, with what came since');
select pg_temp.eq(pg_temp.counted(), 3, 'when the first no longer counts');

-- However much there is: a mention every quarter of an hour for three days.
select pg_temp.bo('rooms');
do $$
declare
	sent integer := 0;
	most integer := 0;
begin
	for i in 1..288 loop
		perform pg_temp.pass('15 minutes');
		perform pg_temp.about_bo('3lbcdefgh' || translate(lpad(i::text, 4, '0'), '0189', 'abcd'));
		sent := sent + jsonb_array_length(simcluster.dm_take(10));
		most := greatest(most, (select count(*) from simcluster.dm_people as p, unnest(p.counted) as c (at) where c.at > now() - interval '1 day'));
	end loop;
	perform pg_temp.eq(array[sent, most], array[9, 3], 'three a day and no more');
end $$;

-- ——— Everything in a room: along with the rest, or once a day ———

select pg_temp.bo('rooms', 'announcements', 'room:chat', 'room:polls');
select pg_temp.news('chat', 'chat');
select pg_temp.news('polls', 'poll');
select pg_temp.news('chat', 'chat');
select pg_temp.pass('11 hours');
select pg_temp.eq(pg_temp.goes(), null::text[], 'not by itself before half a day');
select pg_temp.eq((select count(*) from simcluster.room_news_take('push')), 0::bigint, 'nor let go of, as a device''s is');
select pg_temp.about_bo('3lbcdefghij2g');
select pg_temp.pass('30 minutes');
select pg_temp.news('chat', 'map');
select pg_temp.eq(simcluster.dm_take(10) -> 0 -> 'items', '[
	{"kind": "rooms", "why": "mention", "room": "chat", "path": "/chat"},
	{"kind": "news", "rooms": ["chat", "polls"], "about": {"chat:chat": 2, "chat:map": 1, "polls:poll": 1}}
]'::jsonb, 'it goes along with a mention, counted up to then');

select pg_temp.news('chat', 'chat');
select pg_temp.pass('23 hours 59 minutes');
select pg_temp.eq(pg_temp.goes(), null::text[], 'and has none of its own within a day of that');
select pg_temp.pass('1 minute');
select pg_temp.eq(simcluster.dm_take(10) -> 0 -> 'items', '[{"kind": "news", "rooms": ["chat"], "about": {"chat:chat": 1}}]'::jsonb, 'but then does');
select pg_temp.eq(pg_temp.counted(), 1, 'which counts');
select pg_temp.about_bo('3lbcdefghij2h');
select pg_temp.pass('2 hours');
select pg_temp.eq(pg_temp.goes(), null::text[], 'so a mention waits its three hours after it');

-- One a day, with something new every quarter of an hour for three days.
select pg_temp.bo('room:chat');
do $$
declare
	sent integer := 0;
begin
	for i in 1..288 loop
		perform pg_temp.pass('15 minutes');
		perform pg_temp.news('chat', 'chat');
		sent := sent + jsonb_array_length(simcluster.dm_take(10));
	end loop;
	perform pg_temp.eq(sent, 3, 'one a day');
end $$;

-- Rooms they no longer want, and what is counted in them.
select pg_temp.bo('room:chat', 'room:polls');
select pg_temp.news('chat', 'chat');
select pg_temp.news('polls', 'poll');
select simcluster.dm_choose('did:plc:bo', array['mentions', 'room:polls']);
select pg_temp.pass('12 hours');
select pg_temp.eq(simcluster.dm_take(10) -> 0 -> 'items',
	'[{"kind": "news", "rooms": ["polls"], "about": {"polls:poll": 1}}]'::jsonb, 'a room they dropped goes with its count');
select pg_temp.bo('room:polls');
select pg_temp.news('polls', 'poll');
select simcluster.dm_choose('did:plc:bo', array['mentions', 'announcements']);
select pg_temp.pass('13 hours');
select pg_temp.eq(pg_temp.goes(), null::text[], 'and with no room left, nothing');
select pg_temp.eq(pg_temp.counted(), 0, 'which isn''t taken for a message');

-- A page left open since before the site said what is new says only the room.
select pg_temp.bo('room:chat');
select simcluster.push_relay_claim('did:plc:ada', '[{"why": "news", "room": "chat"}]');
select pg_temp.pass('12 hours');
select pg_temp.eq(simcluster.dm_take(10) -> 0 -> 'items', '[{"kind": "news", "rooms": ["chat"]}]'::jsonb, 'a room with no count');

-- ——— Announcements: at once, whatever else has gone ———

select pg_temp.bo('rooms', 'announcements', 'room:chat');
select simcluster.dm_announce('{"text": "Hello", "link": null}');
select pg_temp.eq(simcluster.dm_take(10) -> 0 -> 'items', '[{"kind": "announcements", "text": "Hello", "link": null}]'::jsonb, 'at once');
select simcluster.dm_announce('{"text": "Hello again", "link": null}');
select pg_temp.eq(pg_temp.goes(), array['announcements'], 'and another');
select pg_temp.eq(pg_temp.counted(), 0, 'neither counts');
update simcluster.dm_people set counted = array[now() - interval '3 hours', now() - interval '2 hours', now() - interval '1 hour'] where did = 'did:plc:bo';
select pg_temp.about_bo('3lbcdefghij2i');
select pg_temp.news('chat', 'chat');
select pg_temp.pass('40 minutes');
select pg_temp.eq(pg_temp.goes(), null::text[], 'with no more to come that day, a mention waits');
select simcluster.dm_announce('{"text": "Party", "link": null}');
select pg_temp.eq(pg_temp.goes(), array['mention', 'announcements', 'news'], 'but an announcement goes, and takes it along');
select pg_temp.eq(pg_temp.counted(), 3, 'without counting');

-- What couldn't be sent for a while is let go: an announcement in six hours, a mention in two days.
select pg_temp.bo('rooms', 'announcements');
select simcluster.dm_announce('{"text": "Old", "link": null}');
select pg_temp.about_bo('3lbcdefghij2j');
select pg_temp.pass('7 hours');
select pg_temp.eq(pg_temp.goes(), array['mention'], 'an old announcement');
select pg_temp.about_bo('3lbcdefghij2k');
select pg_temp.pass('49 hours');
select pg_temp.eq(pg_temp.goes(), null::text[], 'and an old mention');

-- ——— Reports: ten minutes, and they don't count ———

select pg_temp.bo('rooms', 'reports');
update simcluster.dm_people set counted = array[now() - interval '3 hours', now() - interval '2 hours', now() - interval '1 hour'] where did = 'did:plc:bo';
select pg_temp.about_bo('3lbcdefghij2m', 'report');
select pg_temp.pass('9 minutes');
select pg_temp.eq(pg_temp.goes(), null::text[], 'a report waits ten minutes');
select pg_temp.about_bo('3lbcdefghij2n', 'report', 'polls');
select pg_temp.pass('1 minute');
select pg_temp.eq(pg_temp.goes(), array['report', 'report'], 'then goes with the next, though they have had three');
select pg_temp.eq(pg_temp.counted(), 3, 'without counting');

-- ——— What they have been on the site to see ———

select pg_temp.bo('rooms', 'reports', 'room:chat');
select pg_temp.about_bo('3lbcdefghij2o');
select pg_temp.about_bo('3lbcdefghij2p', 'comment', 'polls');
select pg_temp.about_bo('3lbcdefghij2q', 'report');
select pg_temp.news('chat', 'chat');
select pg_temp.pass('5 minutes');
select pg_temp.about_bo('3lbcdefghij2r', 'reply');
select simcluster.push_relay_claim('did:plc:bo', '[{"why": "here"}]');
select pg_temp.pass('30 minutes');
select pg_temp.eq(pg_temp.goes(), array['report', 'reply'], 'is dropped, but for a report and what had only just come');

-- ——— Digests: at their time, and they don't count ———

-- With the clock stopped at a digest's time.
reset role;
create or replace function simcluster.digest_time(p_every text, p_now timestamptz)
returns timestamptz language sql stable as $$ select p_now $$;
set role service_role;
select pg_temp.bo('mentions', 'digest:daily');
update simcluster.dm_people set counted = array[now() - interval '1 hour'] where did = 'did:plc:bo';
select pg_temp.news('polls', 'poll');
select pg_temp.pass('13 hours');
update simcluster.dm_people set counted = array[now() - interval '1 hour'] where did = 'did:plc:bo';
select pg_temp.about_bo('3lbcdefghij2s');
select pg_temp.eq(pg_temp.goes(), array['mention', 'day'], 'a digest goes an hour after a message, and takes a mention along');
select pg_temp.eq(pg_temp.counted(), 1, 'without counting');

-- ——— Devices, as they were ———

reset role;
insert into simcluster.push_subscriptions (endpoint, p256dh, auth, kinds, did)
values ('https://fcm.googleapis.com/fcm/send/di', repeat('A', 87), repeat('B', 22), array['room:chat'], 'did:plc:di');
set role service_role;
select pg_temp.news('chat', 'chat');
select pg_temp.eq((select count(*) from simcluster.room_news_take('push')), 0::bigint, 'a device waits');
select pg_temp.pass('16 minutes');
select pg_temp.eq((select jsonb_agg(t) from simcluster.room_news_take('push') as t),
	'[{"did": "did:plc:di", "every": "hour", "rooms": ["chat"], "about": {"chat:chat": 1}}]'::jsonb, 'a quarter of an hour');
select pg_temp.news('chat', 'chat');
select pg_temp.pass('40 minutes');
select pg_temp.eq((select count(*) from simcluster.room_news_take('push')), 0::bigint, 'and isn''t told twice in an hour');
select pg_temp.pass('20 minutes');
select pg_temp.eq((select count(*) from simcluster.room_news_take('push')), 1::bigint, 'but is after it');
select pg_temp.news('chat', 'chat');
select pg_temp.pass('7 hours');
select pg_temp.eq((select count(*) from simcluster.room_news_take('push')), 0::bigint, 'and nothing six hours old');

reset role;
\o
\echo 'pace: all checks passed'
