-- Checks 009_seen_there.sql against a local Postgres, on a fresh database with
-- 001, 004, 006, 007 and 008 loaded. Not for Supabase. test_push.sql,
-- test_dm.sql, test_notice_kinds.sql and test_reports.sql should pass with 009
-- loaded as well.
--
--   createdb sc_seen
--   psql -d sc_seen -f consumer/sql/roles.sql
--   psql -v ON_ERROR_STOP=1 -d sc_seen -f consumer/sql/001_simcluster.sql \
--     -f consumer/sql/004_push.sql -f consumer/sql/006_dm.sql \
--     -f consumer/sql/007_notice_kinds.sql -f consumer/sql/008_reports.sql \
--     -f consumer/sql/009_seen_there.sql -f consumer/sql/test_seen_there.sql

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

-- What the browser of someone who has written hands over: whoever it is about, and the room.
create or replace function pg_temp.wrote(p_from text, p_rkey text, p_room text, p_to text default null, p_why text default 'mention')
returns jsonb language sql as $$
	select simcluster.push_relay_claim(p_from, jsonb_build_array(jsonb_build_object('why', 'news', 'room', p_room))
		|| case when p_to is null then '[]' else jsonb_build_array(jsonb_build_object(
			'ref', p_from || '/' || p_rkey, 'to', p_to, 'why', p_why, 'room', p_room, 'path', '/' || p_room)) end);
$$;
create or replace function pg_temp.waits(p_did text)
returns text[] language sql as $$
	select coalesce(array_agg(coalesce(item ->> 'why', kind) order by id), '{}') from simcluster.dm_queue where did = p_did;
$$;

set role service_role;
select simcluster.dm_choose('did:plc:bo', array['rooms', 'room:arcade']);
select simcluster.dm_stands('did:plc:bo', 'ok', 'convo1', now());

-- ——— What someone has seen isn't sent, and what they haven't is ———

select pg_temp.wrote('did:plc:ada', '3lbcdefghij2a', 'polls', 'did:plc:bo', 'comment');
select pg_temp.wrote('did:plc:ada', '3lbcdefghij2b', 'chat', 'did:plc:bo');
select pg_temp.wrote('did:plc:ada', '3lbcdefghij2c', 'icebreakers', 'did:plc:bo', 'answer-reply');
select simcluster.push_relay_claim('did:plc:bo', '[{"why": "here"}]');
select pg_temp.eq(pg_temp.waits('did:plc:bo'), array['comment', 'mention', 'answer-reply'], 'being on the site drops nothing');
select pg_temp.wrote('did:plc:bo', '3lbcdefghij2d', 'chat');
select pg_temp.eq(pg_temp.waits('did:plc:bo'), array['comment', 'answer-reply'], 'writing in the chat drops what was in the chat');
select pg_temp.wrote('did:plc:bo', '3lbcdefghij2e', 'icebreakers', 'did:plc:ada', 'reply');
select pg_temp.eq(pg_temp.waits('did:plc:bo'), array['comment'], 'and answering in a room what was there');
select pg_temp.wrote('did:plc:bo', '3lbcdefghij2f', 'whiteboard');
select pg_temp.eq(pg_temp.waits('did:plc:bo'), array['comment'], 'a room with nothing waiting drops nothing');
select pg_temp.eq(pg_temp.waits('did:plc:ada'), '{}'::text[], 'nothing for someone who has not asked');

-- A site from before 007 says only who a line is about, and that names the room as well.
select simcluster.push_relay_claim('did:plc:bo', jsonb_build_array(jsonb_build_object(
	'ref', 'did:plc:bo/3lbcdefghij2g', 'to', 'did:plc:ada', 'why', 'mention', 'room', 'polls', 'path', '/polls')));
select pg_temp.eq(pg_temp.waits('did:plc:bo'), '{}'::text[], 'from an older site too');

-- Reporting something in a room isn't writing in it.
select pg_temp.wrote('did:plc:ada', '3lbcdefghij2h', 'chat', 'did:plc:bo');
select simcluster.push_relay_claim('did:plc:bo', jsonb_build_array(jsonb_build_object(
	'ref', 'did:plc:bo/3lbcdefghij2i', 'to', 'did:plc:cy', 'why', 'report', 'room', 'chat', 'path', '/backroom')));
select pg_temp.eq(pg_temp.waits('did:plc:bo'), array['mention'], 'a report drops nothing');

-- What is left goes after its minute.
select pg_temp.eq(simcluster.dm_take(10), '[]'::jsonb, 'nothing in the first minute');
reset role;
update simcluster.dm_queue set due_at = now() where did = 'did:plc:bo';
set role service_role;
select pg_temp.eq(simcluster.dm_take(10) -> 0 -> 'items' -> 0 ->> 'why', 'mention', 'then it is sent');

-- ——— What is new in a room is still not news to someone who is there ———

select pg_temp.wrote('did:plc:ada', '3lbcdefghij2j', 'arcade');
select pg_temp.eq((select rooms from simcluster.room_news where did = 'did:plc:bo' and via = 'dm'), array['arcade'], 'a room with something new');
select pg_temp.wrote('did:plc:bo', '3lbcdefghij2k', 'chat');
select pg_temp.eq((select rooms from simcluster.room_news where did = 'did:plc:bo' and via = 'dm'), '{}'::text[], 'not once they are there');

reset role;
\o
\echo 'seen there: all checks passed'
