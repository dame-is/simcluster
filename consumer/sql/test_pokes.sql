-- Checks 005_pokes.sql against a local Postgres, on a fresh database with
-- 001 and 004 loaded. Not for Supabase.
--
--   createdb sc_pokes
--   psql -d sc_pokes -f consumer/sql/roles.sql
--   psql -v ON_ERROR_STOP=1 -d sc_pokes -f consumer/sql/001_simcluster.sql \
--     -f consumer/sql/004_push.sql -f consumer/sql/005_pokes.sql -f consumer/sql/test_pokes.sql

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

\set key '''BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM'''
\set secret '''tBHItJI5svbpez7KI4CCXg'''

-- Replacing the function kept who may call it: the public key, and nobody may read what it keeps.
select pg_temp.eq(has_function_privilege('anon', 'simcluster.push_relay(text, jsonb)', 'execute'),
	true, 'the public key can still hand a relay in');
select pg_temp.eq(has_table_privilege('anon', 'simcluster.push_relays', 'select'),
	false, 'and still can''t read them');

-- A member's device that wants the rooms, tied to them.
set role anon;
select simcluster.push_register('https://fcm.googleapis.com/fcm/send/bo', :key, :secret, array['rooms']);
reset role;
update simcluster.push_subscriptions set did = 'did:plc:bo' where endpoint = 'https://fcm.googleapis.com/fcm/send/bo';

-- A poke is taken, and so is what was taken before.
set role anon;
select simcluster.push_relay('aaa.bbb.ccc',
	'[{"ref": "did:plc:ada/3lbcdefghij2a", "to": "did:plc:bo", "why": "poke", "room": "floor", "path": "/#poked"}]'::jsonb);
select simcluster.push_relay('aaa.bbb.ccc',
	'[{"ref": "did:plc:ada/3lbcdefghij2b", "to": "did:plc:bo", "why": "mention", "room": "chat", "path": "/chat"}]'::jsonb);

-- A poke is in no room, and nothing in a room is a poke.
do $$
declare
	bad jsonb[] := array[
		'[{"ref": "did:plc:ada/3lbcdefghij2a", "to": "did:plc:bo", "why": "poke", "room": "chat", "path": "/chat"}]',
		'[{"ref": "did:plc:ada/3lbcdefghij2a", "to": "did:plc:bo", "why": "mention", "room": "floor", "path": "/"}]',
		'[{"ref": "did:plc:ada/3lbcdefghij2a", "to": "did:plc:bo", "why": "poke", "room": "arcade", "path": "/arcade"}]',
		'[{"ref": "did:plc:ada/3lbcdefghij2a", "to": "did:plc:bo", "why": "nudge", "room": "floor", "path": "/"}]',
		'[{"ref": "did:plc:ada/3lbcdefghij2a", "to": "did:plc:bo", "why": "poke", "room": "floor", "path": "//evil.example"}]',
		'[{"ref": "did:plc:ada/3lbcdefghij2a", "to": "did:plc:bo", "why": "poke", "room": "floor"}]'
	]::jsonb[];
	b jsonb;
begin
	foreach b in array bad loop
		begin
			perform simcluster.push_relay('aaa.bbb.ccc', b);
			raise exception 'FAIL took a relay it should not: %', b;
		exception when invalid_parameter_value then null;
		end;
	end loop;
end $$;
reset role;

-- The consumer takes both, once.
set role service_role;
select pg_temp.eq(jsonb_array_length(simcluster.push_relays_take(10)), 2, 'two relays waiting');

-- Once the proof holds, a poke is claimed as anything else is: for a device that wants the rooms, once.
select pg_temp.eq(simcluster.push_relay_claim('did:plc:ada',
	'[{"ref": "did:plc:ada/3lbcdefghij2a", "to": "did:plc:bo", "why": "poke", "room": "floor", "path": "/#poked"}]'::jsonb),
	'[{"ref": "did:plc:ada/3lbcdefghij2a", "to": "did:plc:bo", "why": "poke", "room": "floor", "path": "/#poked"}]'::jsonb,
	'bo is told of the poke');
select pg_temp.eq(simcluster.push_relay_claim('did:plc:ada',
	'[{"ref": "did:plc:ada/3lbcdefghij2a", "to": "did:plc:bo", "why": "poke", "room": "floor", "path": "/#poked"}]'::jsonb),
	'[]'::jsonb, 'the same poke tells bo once');
select pg_temp.eq(simcluster.push_relay_claim('did:plc:eve',
	'[{"ref": "did:plc:ada/3lbcdefghij2c", "to": "did:plc:bo", "why": "poke", "room": "floor", "path": "/#poked"}]'::jsonb),
	'[]'::jsonb, 'not a poke of someone else''s');
reset role;

-- Nobody bo blocks, and nobody who blocks bo, can have bo told of a poke.
insert into simcluster.graph_records (actor, kind, rkey, subject) values
	('did:plc:bo', 'block', 'b1', 'did:plc:mal'),
	('did:plc:dee', 'block', 'b2', 'did:plc:bo');
set role service_role;
select pg_temp.eq(simcluster.push_relay_claim('did:plc:mal',
	'[{"ref": "did:plc:mal/3lbcdefghij2d", "to": "did:plc:bo", "why": "poke", "room": "floor", "path": "/#poked"}]'::jsonb),
	'[]'::jsonb, 'not from someone bo blocks');
select pg_temp.eq(simcluster.push_relay_claim('did:plc:dee',
	'[{"ref": "did:plc:dee/3lbcdefghij2e", "to": "did:plc:bo", "why": "poke", "room": "floor", "path": "/#poked"}]'::jsonb),
	'[]'::jsonb, 'not from someone who blocks bo');

-- Ten a person an hour from one writer, pokes and everything else together.
do $$
declare
	n integer := 0;
	i integer;
begin
	for i in 1..12 loop
		n := n + jsonb_array_length(simcluster.push_relay_claim('did:plc:ada', jsonb_build_array(jsonb_build_object(
			'ref', 'did:plc:ada/3lbcdefghk' || lpad(i::text, 3, '0'), 'to', 'did:plc:bo', 'why', 'poke',
			'room', 'floor', 'path', '/#poked'))));
	end loop;
	-- One already went above, so nine more.
	if n <> 9 then raise exception 'FAIL ten an hour: % more went', n; end if;
end $$;
reset role;

\o
\echo 'pokes: all checks passed'
