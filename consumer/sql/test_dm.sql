-- Checks 006_dm.sql against a local Postgres, on a fresh database with 001
-- and 004 loaded. Not for Supabase.
--
--   createdb sc_dm
--   psql -d sc_dm -f consumer/sql/roles.sql
--   psql -v ON_ERROR_STOP=1 -d sc_dm -f consumer/sql/001_simcluster.sql \
--     -f consumer/sql/004_push.sql -f consumer/sql/006_dm.sql -f consumer/sql/test_dm.sql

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

-- One relay, as the consumer hands it over.
create or replace function pg_temp.relay(p_from text, p_to text, p_rkey text, p_why text default 'mention')
returns integer language sql as $$
	select jsonb_array_length(simcluster.push_relay_claim(p_from, jsonb_build_array(jsonb_build_object(
		'ref', p_from || '/' || p_rkey, 'to', p_to, 'why', p_why, 'room', 'chat', 'path', '/chat#line-a'))));
$$;

-- ——— What a browser can do ———

set role anon;
select pg_temp.eq(simcluster.dm_from(), null::text, 'nobody to send before the consumer says so');
do $$
begin
	perform simcluster.dm_ask('aaa.bbb.ccc', array['rooms']);
	raise exception 'FAIL took an ask with nothing being sent';
exception when object_not_in_prerequisite_state then null;
end $$;
reset role;

set role service_role;
select simcluster.dm_sending('news.example.com');
select simcluster.dm_sending('news.example.com');
reset role;

set role anon;
select pg_temp.eq(simcluster.dm_from(), 'news.example.com', 'who sends');
select simcluster.dm_ask('aaa.bbb.ccc', array['rooms', 'nonsense', 'rooms']) as ticket \gset
select simcluster.dm_ask('aaa.bbb.ddd') as looking \gset
select pg_temp.eq(simcluster.dm_answer(:'ticket'), null::jsonb, 'no answer yet');
do $$
declare
	t text;
begin
	begin
		perform simcluster.dm_ask('not a token', array['rooms']);
		raise exception 'FAIL took a proof that is not a token';
	exception when invalid_parameter_value then null;
	end;
	foreach t in array array['dm_people', 'dm_queue', 'dm_asks', 'dm_sender'] loop
		begin
			execute format('select count(*) from simcluster.%I', t);
			raise exception 'FAIL read % with the public key', t;
		exception when insufficient_privilege then null;
		end;
	end loop;
	begin
		perform simcluster.dm_choose('did:plc:bo', array['rooms']);
		raise exception 'FAIL chose for someone with the public key';
	exception when insufficient_privilege then null;
	end;
	begin
		perform simcluster.dm_take(1);
		raise exception 'FAIL took the queue with the public key';
	exception when insufficient_privilege then null;
	end;
end $$;
reset role;

-- ——— Answers ———

set role service_role;
select pg_temp.eq((select kinds from simcluster.dm_asks where ticket = :'ticket'), array['rooms'], 'only kinds there are, once each');
select pg_temp.eq((select kinds from simcluster.dm_asks where ticket = :'looking'), null::text[], 'only looking');
select simcluster.dm_answered(jsonb_build_array(jsonb_build_object('ticket', :'ticket', 'answer', '{"kinds": ["rooms"]}'::jsonb)));
reset role;
set role anon;
select pg_temp.eq(simcluster.dm_answer(:'ticket'), '{"kinds": ["rooms"]}'::jsonb, 'the ticket''s answer');
select pg_temp.eq(simcluster.dm_answer(:'looking'), null::jsonb, 'and nobody else''s');
select pg_temp.eq(simcluster.dm_answer(gen_random_uuid()), null::jsonb, 'nothing for a guess');
reset role;
update simcluster.dm_asks set created_at = now() - interval '11 minutes' where ticket = :'ticket';
set role service_role;
select simcluster.dm_answered('[]');
select pg_temp.eq((select count(*) from simcluster.dm_asks), 1::bigint, 'an old ask is let go');

-- ——— Choosing ———

select pg_temp.eq(simcluster.dm_choose('did:plc:bo', array['announcements', 'rooms']) ->> 'standing', 'new', 'new, until a message has gone');
select pg_temp.eq(pg_temp.relay('did:plc:ada', 'did:plc:bo', '3lbcdefghij2a'), 0, 'nothing for someone not messaged yet');
select simcluster.dm_stands('did:plc:bo', 'ok', 'convo1', now());
select pg_temp.eq(
	simcluster.dm_choose('did:plc:bo', array['announcements', 'rooms']),
	'{"kinds": ["announcements", "rooms"], "standing": "ok", "convo": "convo1"}'::jsonb, 'kept as it was');

-- ——— From the rooms ———

select pg_temp.eq(pg_temp.relay('did:plc:ada', 'did:plc:bo', '3lbcdefghij2b'), 1, 'someone with messages on and no device');
select pg_temp.eq(pg_temp.relay('did:plc:ada', 'did:plc:bo', '3lbcdefghij2b'), 0, 'once');
select pg_temp.eq(pg_temp.relay('did:plc:ada', 'did:plc:cy', '3lbcdefghij2b'), 0, 'not someone without them');
select pg_temp.eq((select item from simcluster.dm_queue), '{"why": "mention", "room": "chat", "path": "/chat#line-a"}'::jsonb, 'no words, and not whose');
select pg_temp.eq(simcluster.dm_take(10), '[]'::jsonb, 'it waits a minute');
reset role;
update simcluster.dm_queue set due_at = now() where did = 'did:plc:bo';
set role service_role;
select pg_temp.relay('did:plc:cy', 'did:plc:bo', '3lbcdefghij2c');
select simcluster.dm_take(10) as took \gset
select pg_temp.eq(jsonb_array_length(:'took'::jsonb), 1, 'one message');
select pg_temp.eq(jsonb_array_length(:'took'::jsonb -> 0 -> 'items'), 2, 'with everything waiting in it');
select pg_temp.eq(:'took'::jsonb -> 0 -> 'items' -> 0 ->> 'kind', 'rooms', 'and what each is');
select pg_temp.eq(:'took'::jsonb -> 0 ->> 'convo', 'convo1', 'and where it goes');
select pg_temp.eq(simcluster.dm_take(10), '[]'::jsonb, 'taken once');

-- Ten minutes between them, but for a call.
select pg_temp.relay('did:plc:ada', 'did:plc:bo', '3lbcdefghij2d');
reset role;
update simcluster.dm_queue set due_at = now() where did = 'did:plc:bo';
set role service_role;
select pg_temp.eq(simcluster.dm_take(10), '[]'::jsonb, 'not a second in ten minutes');
select pg_temp.relay('did:plc:ada', 'did:plc:bo', '3lbcdefghij2e', 'call');
select pg_temp.eq(jsonb_array_length(simcluster.dm_take(10) -> 0 -> 'items'), 2, 'a call goes at once, with the rest');

-- Someone who writes is there already.
select pg_temp.relay('did:plc:ada', 'did:plc:bo', '3lbcdefghij2f');
select pg_temp.relay('did:plc:bo', 'did:plc:ada', '3lbcdefghij2g');
select pg_temp.eq((select count(*) from simcluster.dm_queue), 0::bigint, 'nothing waits for someone who has just written');

-- ——— Announcements ———

select simcluster.dm_choose('did:plc:cy', array['rooms']);
select simcluster.dm_stands('did:plc:cy', 'ok', 'convo2');
select pg_temp.eq(simcluster.dm_announce('{"text": "Hello", "link": null}'), 1, 'only who wants them');
reset role;
update simcluster.dm_people set sent_at = now() - interval '11 minutes' where did = 'did:plc:bo';
set role service_role;
select pg_temp.eq(simcluster.dm_take(10) -> 0 -> 'items', '[{"kind": "announcements", "text": "Hello", "link": null}]'::jsonb, 'the announcement');

-- Old news is let go.
select simcluster.dm_announce('{"text": "Old", "link": null}');
reset role;
update simcluster.dm_people set sent_at = null where did = 'did:plc:bo';
update simcluster.dm_queue set created_at = now() - interval '7 hours' where did = 'did:plc:bo';
set role service_role;
select pg_temp.eq(simcluster.dm_take(10), '[]'::jsonb, 'not after six hours');

-- ——— Stopping ———

select simcluster.dm_announce('{"text": "Hello", "link": null}');
select simcluster.dm_stands('did:plc:bo', 'stopped', null, now());
select pg_temp.eq((select count(*) from simcluster.dm_queue), 0::bigint, 'nothing waits after STOP');
select pg_temp.eq(pg_temp.relay('did:plc:ada', 'did:plc:bo', '3lbcdefghij2h'), 0, 'nor is anything added');
select pg_temp.eq(simcluster.dm_announce('{"text": "Hello", "link": null}'), 0, 'announcements either');
select pg_temp.eq(simcluster.dm_choose('did:plc:bo', array['rooms']) ->> 'standing', 'new', 'choosing again starts afresh');
select simcluster.dm_stands('did:plc:bo', 'ok');
select pg_temp.eq((select convo from simcluster.dm_people where did = 'did:plc:bo'), 'convo1', 'in the same conversation');

-- Dropping a kind drops what waited of it, and off forgets them.
select pg_temp.relay('did:plc:ada', 'did:plc:bo', '3lbcdefghij2i');
select simcluster.dm_choose('did:plc:bo', array['announcements']);
select pg_temp.eq((select count(*) from simcluster.dm_queue), 0::bigint, 'nothing of a kind they dropped');
select simcluster.dm_announce('{"text": "Hello", "link": null}');
select pg_temp.eq(simcluster.dm_choose('did:plc:bo', '{}'), null::jsonb, 'off');
select pg_temp.eq((select count(*) from simcluster.dm_people where did = 'did:plc:bo'), 0::bigint, 'and forgotten');
select pg_temp.eq((select count(*) from simcluster.dm_queue), 0::bigint, 'with what was waiting');
reset role;

-- A consumer that has stopped sending is no longer offered.
update simcluster.dm_sender set at = now() - interval '3 hours' where one;
set role anon;
select pg_temp.eq(simcluster.dm_from(), null::text, 'no sender once it goes quiet');
reset role;

\o
\echo 'messages: all checks passed'
