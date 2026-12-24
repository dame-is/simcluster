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
		'ref', 'did:plc:ada/' || p_rkey, 'to', 'did:plc:bo', 'why', p_why, 'room', p_room, 'path', '/' || p_room)));
$$;
create or replace function pg_temp.news(p_room text, p_what text)
returns jsonb language sql as $$
	select simcluster.push_relay_claim('did:plc:ada', jsonb_build_array(jsonb_build_object(
		'why', 'news', 'room', p_room, 'what', p_what)));
$$;
-- Time going by, for everything that is waiting and for when they were last sent one.
create or replace function pg_temp.pass(p_time interval)
returns void language plpgsql as $$
begin
	update simcluster.dm_queue set created_at = created_at - p_time, due_at = due_at - p_time where did is not null;
	update simcluster.room_news set since = since - p_time, told_at = told_at - p_time where did is not null;
	update simcluster.dm_people set sent_at = sent_at - p_time where did is not null;
end;
$$;
-- What the one message there is holds, by what each thing is; null when none goes.
create or replace function pg_temp.goes()
returns text[] language sql as $$
	select array_agg(coalesce(i ->> 'why', i ->> 'every', i ->> 'kind') order by ord)
	from jsonb_array_elements(simcluster.dm_take(10) -> 0 -> 'items') with ordinality as x (i, ord);
$$;

set role service_role;

-- ——— The first thing waits an hour ———

select simcluster.dm_choose('did:plc:bo', array['rooms', 'announcements', 'room:chat', 'room:polls']);
select simcluster.dm_stands('did:plc:bo', 'ok', 'convo1');
select pg_temp.eq(pg_temp.goes(), null::text[], 'nothing with nothing waiting');
select pg_temp.about_bo('3lbcdefghij2a');
select pg_temp.pass('59 minutes');
select pg_temp.eq(pg_temp.goes(), null::text[], 'not within the hour');
select pg_temp.about_bo('3lbcdefghij2b', 'comment', 'polls');
select pg_temp.news('chat', 'chat');
select pg_temp.news('polls', 'poll');
select pg_temp.news('chat', 'chat');
select simcluster.dm_announce('{"text": "Hello", "link": null}');
select pg_temp.pass('2 minutes');
select simcluster.dm_take(10) as took \gset
select pg_temp.eq(jsonb_array_length(:'took'::jsonb), 1, 'then one message');
select pg_temp.eq(:'took'::jsonb -> 0 -> 'items', '[
	{"kind": "rooms", "why": "mention", "room": "chat", "path": "/chat"},
	{"kind": "rooms", "why": "comment", "room": "polls", "path": "/polls"},
	{"kind": "announcements", "text": "Hello", "link": null},
	{"kind": "news", "rooms": ["chat", "polls"], "about": {"chat:chat": 2, "polls:poll": 1}}
]'::jsonb, 'with all there is by then, however lately');
select pg_temp.eq(:'took'::jsonb -> 0 ->> 'convo', 'convo1', 'and where it goes');
select pg_temp.eq((select count(*) from simcluster.dm_queue) + (select count(*) from simcluster.room_news), 0::bigint, 'and nothing left behind');

-- ——— Eight hours between them, whatever it is ———

select pg_temp.about_bo('3lbcdefghij2c', 'call');
select pg_temp.news('chat', 'chat');
select simcluster.dm_announce('{"text": "Hello again", "link": null}');
select pg_temp.eq(pg_temp.goes(), null::text[], 'a call waits like the rest');
select pg_temp.pass('5 hours');
select pg_temp.news('chat', 'map');
select pg_temp.pass('2 hours 59 minutes');
select pg_temp.eq((select count(*) from simcluster.room_news_take('push')), 0::bigint, 'nothing for a device');
select pg_temp.eq(pg_temp.goes(), null::text[], 'not before the eight hours');
select pg_temp.pass('1 minute');
select simcluster.dm_take(10) -> 0 -> 'items' as items \gset
select pg_temp.eq(jsonb_array_length(:'items'::jsonb), 3, 'then all of it');
select pg_temp.eq(:'items'::jsonb -> 2, '{"kind": "news", "rooms": ["chat"], "about": {"chat:chat": 1, "chat:map": 1}}'::jsonb, 'with a room counted from the first of it, more than six hours on');

-- Three a day at most, however much there is: something new every quarter of an hour for two days.
do $$
declare
	sent integer := 0;
begin
	for i in 1..192 loop
		perform pg_temp.pass('15 minutes');
		perform pg_temp.news('chat', 'chat');
		sent := sent + jsonb_array_length(simcluster.dm_take(10));
	end loop;
	perform pg_temp.eq(sent, 6, 'three a day at most');
end $$;

-- ——— What is dropped meanwhile ———

update simcluster.dm_people set sent_at = null where did = 'did:plc:bo';
delete from simcluster.room_news where did = 'did:plc:bo';
select pg_temp.about_bo('3lbcdefghij2d');
select pg_temp.about_bo('3lbcdefghij2e', 'comment', 'polls');
select pg_temp.news('polls', 'poll');
select pg_temp.pass('30 minutes');
select simcluster.push_relay_claim('did:plc:bo', '[{"why": "news", "room": "chat", "what": "chat"}]');
select pg_temp.pass('31 minutes');
select pg_temp.eq(pg_temp.goes(), array['comment'], 'what they have been here for, and what was in the room they wrote in');

-- Rooms they no longer want, and what is counted in them.
select pg_temp.pass('9 hours');
select pg_temp.news('chat', 'chat');
select pg_temp.news('polls', 'poll');
select simcluster.dm_choose('did:plc:bo', array['mentions', 'room:polls']);
select pg_temp.pass('1 hour');
select pg_temp.eq(simcluster.dm_take(10) -> 0 -> 'items',
	'[{"kind": "news", "rooms": ["polls"], "about": {"polls:poll": 1}}]'::jsonb, 'a room they dropped goes with its count');
select pg_temp.pass('9 hours');
select pg_temp.news('polls', 'poll');
select simcluster.dm_choose('did:plc:bo', array['mentions', 'announcements']);
select pg_temp.pass('1 hour');
select pg_temp.eq(pg_temp.goes(), null::text[], 'and with no room left, nothing');
select pg_temp.eq((select sent_at < now() - interval '9 hours' from simcluster.dm_people where did = 'did:plc:bo'), true, 'which isn''t taken for a message');

-- A page left open since before the site said what is new says only the room.
select simcluster.dm_choose('did:plc:bo', array['room:chat']);
delete from simcluster.room_news where did = 'did:plc:bo';
select simcluster.push_relay_claim('did:plc:ada', '[{"why": "news", "room": "chat"}]');
select pg_temp.pass('1 hour');
select pg_temp.eq(simcluster.dm_take(10) -> 0 -> 'items', '[{"kind": "news", "rooms": ["chat"]}]'::jsonb, 'a room with no count');

-- A day old is no longer news.
select simcluster.dm_choose('did:plc:bo', array['mentions', 'room:chat']);
select pg_temp.about_bo('3lbcdefghij2f');
select pg_temp.news('chat', 'chat');
select pg_temp.pass('25 hours');
select pg_temp.eq(pg_temp.goes(), null::text[], 'let go after a day');

-- ——— Digests ———

-- With the clock stopped at a digest's time, it takes the rest with it, but no sooner than any other message.
reset role;
create or replace function simcluster.digest_time(p_every text, p_now timestamptz)
returns timestamptz language sql stable as $$ select p_now $$;
set role service_role;
select simcluster.dm_choose('did:plc:bo', array['mentions', 'digest:daily']);
select pg_temp.news('polls', 'poll');
select pg_temp.pass('13 hours');
select pg_temp.about_bo('3lbcdefghij2g');
select pg_temp.eq(pg_temp.goes(), array['mention', 'day'], 'a digest goes when it is time for it, with what has only just come');
select pg_temp.news('polls', 'poll');
select pg_temp.pass('13 hours');
update simcluster.dm_people set sent_at = now() - interval '7 hours' where did = 'did:plc:bo';
select pg_temp.eq(pg_temp.goes(), null::text[], 'and waits for the eight hours too');
select pg_temp.pass('1 hour');
select pg_temp.eq(pg_temp.goes(), array['day'], 'then it goes');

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
