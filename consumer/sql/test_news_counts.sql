-- Checks 010_news_counts.sql against a local Postgres, on a fresh database with
-- 001, 004 and 006 to 009 loaded. Not for Supabase. test_push.sql, test_dm.sql,
-- test_notice_kinds.sql, test_reports.sql and test_seen_there.sql should pass
-- with 010 loaded as well.
--
--   createdb sc_counts
--   psql -d sc_counts -f consumer/sql/roles.sql
--   psql -v ON_ERROR_STOP=1 -d sc_counts -f consumer/sql/001_simcluster.sql \
--     -f consumer/sql/004_push.sql -f consumer/sql/006_dm.sql \
--     -f consumer/sql/007_notice_kinds.sql -f consumer/sql/008_reports.sql \
--     -f consumer/sql/009_seen_there.sql -f consumer/sql/010_news_counts.sql \
--     -f consumer/sql/test_news_counts.sql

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

-- What a writer's browser hands over about a room, and what is claimed of it.
create or replace function pg_temp.news(p_room text, p_what text default null)
returns jsonb language sql as $$
	select jsonb_strip_nulls(jsonb_build_object('why', 'news', 'room', p_room, 'what', p_what));
$$;
create or replace function pg_temp.said(p_from text, variadic p_items jsonb[])
returns jsonb language sql as $$
	select simcluster.push_relay_claim(p_from, to_jsonb(p_items));
$$;
create or replace function pg_temp.kept(p_did text, p_every text default 'hour')
returns jsonb language sql as $$
	select jsonb_build_object('rooms', rooms, 'about', about) from simcluster.room_news
	where did = p_did and every = p_every and since is not null;
$$;
create or replace function pg_temp.later(p_did text)
returns void language sql as $$
	update simcluster.room_news set since = since - interval '16 minutes', told_at = null where did = p_did;
$$;

-- ——— What a browser can say ———

set role anon;
select simcluster.push_relay('aaa.bbb.ccc', '[
	{"why": "news", "room": "polls", "what": "comment", "text": "Hello"},
	{"why": "news", "room": "chat", "what": "polls"},
	{"why": "news", "room": "chat", "what": "attic"},
	{"why": "news", "room": "arcade", "what": "comment"},
	{"why": "news", "room": "photos", "what": 7},
	{"why": "news", "room": "photos"}
]');
do $$
begin
	perform simcluster.news_whats();
	raise exception 'FAIL read the list with the public key';
exception when insufficient_privilege then null;
end $$;
reset role;
set role service_role;
select pg_temp.eq(simcluster.push_relays_take(10) -> 0 -> 'items', '[
	{"why": "news", "room": "polls", "what": "comment"},
	{"why": "news", "room": "chat", "what": "polls"},
	{"why": "news", "room": "chat"},
	{"why": "news", "room": "arcade"},
	{"why": "news", "room": "photos"},
	{"why": "news", "room": "photos"}
]'::jsonb, 'what is new is kept when it is one the room has, and the room either way');

-- ——— Everything in a room ———

select simcluster.dm_choose('did:plc:bo', array['room:chat', 'room:polls']);
select simcluster.dm_stands('did:plc:bo', 'ok', 'convo1');
select pg_temp.said('did:plc:ada', pg_temp.news('chat', 'chat'));
select pg_temp.said('did:plc:cy', pg_temp.news('chat', 'chat'));
select pg_temp.said('did:plc:ada', pg_temp.news('chat', 'polls'));
select pg_temp.said('did:plc:ada', pg_temp.news('polls', 'poll'));
select pg_temp.said('did:plc:ada', pg_temp.news('arcade', 'score'));
select pg_temp.said('did:plc:bo', pg_temp.news('whiteboard', 'note'));
select pg_temp.eq(pg_temp.kept('did:plc:bo'), null::jsonb, 'writing anywhere clears it, counts and all');
select pg_temp.said('did:plc:ada', pg_temp.news('chat', 'chat'));
select pg_temp.said('did:plc:cy', pg_temp.news('chat', 'chat'));
select pg_temp.said('did:plc:ada', pg_temp.news('chat', 'polls'), pg_temp.news('chat', 'map'));
select pg_temp.said('did:plc:ada', pg_temp.news('polls', 'poll'));
select pg_temp.said('did:plc:ada', pg_temp.news('polls'));
select pg_temp.said('did:plc:ada', pg_temp.news('arcade', 'score'));
select pg_temp.eq(pg_temp.kept('did:plc:bo'),
	'{"rooms": ["chat", "polls"], "about": {"chat:chat": 2, "chat:polls": 1, "chat:map": 1, "polls:poll": 1}}'::jsonb,
	'each is counted, in the rooms they asked for, and one that says only the room is not');
select pg_temp.eq(simcluster.dm_take(10), '[]'::jsonb, 'it waits as before');
select pg_temp.later('did:plc:bo');
select pg_temp.eq(simcluster.dm_take(10) -> 0 -> 'items',
	'[{"kind": "news", "rooms": ["chat", "polls"], "about": {"chat:chat": 2, "chat:polls": 1, "chat:map": 1, "polls:poll": 1}}]'::jsonb, 'and goes with the counts');
select pg_temp.said('did:plc:ada', pg_temp.news('chat', 'chat'));
select pg_temp.eq(pg_temp.kept('did:plc:bo') -> 'about', '{"chat:chat": 1}'::jsonb, 'which start again');

-- Only the rooms they still want.
select pg_temp.said('did:plc:ada', pg_temp.news('polls', 'comment'));
select simcluster.dm_choose('did:plc:bo', array['mentions', 'room:polls']);
select pg_temp.later('did:plc:bo');
select pg_temp.eq((select jsonb_agg(t) from simcluster.room_news_take('dm') as t),
	'[{"did": "did:plc:bo", "every": "hour", "rooms": ["polls"], "about": {"polls:comment": 1}}]'::jsonb, 'a room they dropped goes with its count');
select pg_temp.said('did:plc:ada', pg_temp.news('polls', 'comment'));
select simcluster.dm_choose('did:plc:bo', array['mentions']);
select pg_temp.later('did:plc:bo');
select pg_temp.eq((select count(*) from simcluster.room_news_take('dm')), 0::bigint, 'and with no room left, nothing');

-- ——— Digests ———

select simcluster.dm_choose('did:plc:bo', array['mentions', 'room:arcade', 'digest:weekly']);
select pg_temp.said('did:plc:ada', pg_temp.news('chat', 'chat'), jsonb_build_object(
	'ref', 'did:plc:ada/3lbcdefghij2a', 'to', 'did:plc:bo', 'why', 'reply', 'room', 'chat', 'path', '/chat'));
select pg_temp.said('did:plc:cy', pg_temp.news('chat', 'chat'), pg_temp.news('chat', 'map'));
select pg_temp.said('did:plc:cy', pg_temp.news('arcade', 'score'));
select pg_temp.eq(pg_temp.kept('did:plc:bo', 'week'),
	'{"rooms": ["chat"], "about": {"replies": 1, "chat:chat": 2, "chat:map": 1}}'::jsonb, 'counted beside what is about them, but for a room they are told of anyway');
select pg_temp.eq(pg_temp.kept('did:plc:bo'), '{"rooms": ["arcade"], "about": {"arcade:score": 1}}'::jsonb, 'which has its own');
select pg_temp.said('did:plc:bo', '{"why": "here"}'::jsonb);
select pg_temp.eq(pg_temp.kept('did:plc:bo', 'week'), null::jsonb, 'gone once they have been here');

reset role;
\o
\echo 'counts: all checks passed'
