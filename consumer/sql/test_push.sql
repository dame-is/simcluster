-- Checks 004_push.sql against a local Postgres, on a fresh database with
-- 001 loaded. Not for Supabase.
--
--   createdb sc_push
--   psql -d sc_push -f consumer/sql/roles.sql
--   psql -v ON_ERROR_STOP=1 -d sc_push -f consumer/sql/001_simcluster.sql \
--     -f consumer/sql/004_push.sql -f consumer/sql/test_push.sql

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

-- A browser's keys: 65 bytes and 16 bytes, base64url, as toJSON() gives them.
\set key '''BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM'''
\set secret '''tBHItJI5svbpez7KI4CCXg'''
\set fcm '''https://fcm.googleapis.com/fcm/send/abc:def'''
\set apple '''https://web.push.apple.com/QGuQyavXutnMH'''

-- ——— What a browser can do ———

set role anon;

-- Keeping a device.
select pg_temp.eq(
	simcluster.push_register(:fcm, :key, :secret, array['announcements', 'nonsense', 'announcements']),
	'{"did": null, "kinds": ["announcements"], "refused": null, "checking": false}'::jsonb,
	'a new device, with only kinds there are, once each');
select pg_temp.eq(simcluster.push_status(:fcm, :secret) -> 'kinds', '["announcements"]'::jsonb, 'its status');
select pg_temp.eq(simcluster.push_status(:fcm, 'wrongsecretwrongsecr'), null::jsonb, 'no status without its secret');

-- Changing it needs its secret.
do $$
begin
	perform simcluster.push_register('https://fcm.googleapis.com/fcm/send/abc:def',
		'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',
		'someoneelsessecret00', array['bluesky']);
	raise exception 'FAIL changed a device without its secret';
exception when insufficient_privilege then null;
end $$;

-- A proof waits to be checked.
select pg_temp.eq(
	simcluster.push_register(:fcm, :key, :secret, array['announcements', 'bluesky'], 'aaa.bbb.ccc') ->> 'checking',
	'true', 'a proof is waiting');

-- Only push services; only browser-shaped keys; only token-shaped proofs.
do $$
begin
	perform simcluster.push_register('https://example.com/push', 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',
		'tBHItJI5svbpez7KI4CCXg', array['announcements']);
	raise exception 'FAIL took an endpoint that is not a push service';
exception when invalid_parameter_value then null;
end $$;
do $$
begin
	perform simcluster.push_register('https://fcm.googleapis.com.evil.example/x', 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',
		'tBHItJI5svbpez7KI4CCXg', array['announcements']);
	raise exception 'FAIL took a look-alike host';
exception when invalid_parameter_value then null;
end $$;
do $$
begin
	perform simcluster.push_register('https://web.push.apple.com/x', 'short', 'tBHItJI5svbpez7KI4CCXg', array['announcements']);
	raise exception 'FAIL took a key no browser makes';
exception when invalid_parameter_value then null;
end $$;
do $$
begin
	perform simcluster.push_register('https://web.push.apple.com/x', 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',
		'tBHItJI5svbpez7KI4CCXg', array['announcements'], 'not a token');
	raise exception 'FAIL took a proof that is not a token';
exception when invalid_parameter_value then null;
end $$;

-- The tables can't be read, and the consumer's functions can't be called.
do $$
begin
	perform 1 from simcluster.push_subscriptions;
	raise exception 'FAIL anon could read subscriptions';
exception when insufficient_privilege then null;
end $$;
do $$
begin
	perform 1 from simcluster.push_sent;
	raise exception 'FAIL anon could read what was sent';
exception when insufficient_privilege then null;
end $$;
do $$
begin
	perform simcluster.push_events();
	raise exception 'FAIL anon could call push_events';
exception when insufficient_privilege then null;
end $$;
do $$
begin
	perform simcluster.push_checked('[]');
	raise exception 'FAIL anon could call push_checked';
exception when insufficient_privilege then null;
end $$;

reset role;

-- ——— What the consumer does ———

-- A proof checked and taken: the device is tied to its account.
select pg_temp.eq(simcluster.push_checked(jsonb_build_array(jsonb_build_object(
	'endpoint', :fcm, 'proof', 'aaa.bbb.ccc', 'did', 'did:plc:me'))), 1, 'a proof checked');
select pg_temp.eq((select did from simcluster.push_subscriptions where endpoint = :fcm), 'did:plc:me', 'tied');
select pg_temp.eq((select proof from simcluster.push_subscriptions where endpoint = :fcm), null, 'proof cleared');

-- A proof replaced while it was being checked is left for the next round.
set role anon;
select simcluster.push_register(:fcm, :key, :secret, array['announcements', 'bluesky'], 'ddd.eee.fff');
reset role;
select pg_temp.eq(simcluster.push_checked(jsonb_build_array(jsonb_build_object(
	'endpoint', :fcm, 'proof', 'aaa.bbb.ccc', 'refused', 'stale'))), 0, 'an old proof checks nothing');
select pg_temp.eq(simcluster.push_checked(jsonb_build_array(jsonb_build_object(
	'endpoint', :fcm, 'proof', 'ddd.eee.fff', 'refused', 'expired'))), 1, 'a refused proof');
select pg_temp.eq((select did || ' ' || refused from simcluster.push_subscriptions where endpoint = :fcm),
	'did:plc:me expired', 'a refusal leaves the account it had');

-- Untying.
set role anon;
select pg_temp.eq(simcluster.push_register(:fcm, :key, :secret, array['announcements'], null, true) ->> 'did',
	null, 'untied');
select simcluster.push_register(:fcm, :key, :secret, array['announcements', 'bluesky'], 'ggg.hhh.iii');
reset role;
select simcluster.push_checked(jsonb_build_array(jsonb_build_object(
	'endpoint', :fcm, 'proof', 'ggg.hhh.iii', 'did', 'did:plc:me')));

-- Events: a reply to me, a mention of me, a like (not sent), my own reply
-- (not sent), a follow from someone I block (not sent), and an old reply
-- replayed from long ago (not sent).
select simcluster.ingest(jsonb_build_array(
	jsonb_build_object('at', now(), 'made', now(), 'actor', 'did:plc:ada', 'collection', 'app.bsky.feed.post',
		'rkey', 'r1', 'op', 'create', 'kind', 'reply', 'subject', 'did:plc:me'),
	jsonb_build_object('at', now(), 'made', now(), 'actor', 'did:plc:bo', 'collection', 'app.bsky.feed.post',
		'rkey', 'p1', 'op', 'create', 'kind', 'post', 'mentions', jsonb_build_array('did:plc:me', 'did:plc:zed')),
	jsonb_build_object('at', now(), 'made', now(), 'actor', 'did:plc:ada', 'collection', 'app.bsky.feed.like',
		'rkey', 'l1', 'op', 'create', 'kind', 'like', 'subject', 'did:plc:me'),
	jsonb_build_object('at', now(), 'made', now(), 'actor', 'did:plc:me', 'collection', 'app.bsky.feed.post',
		'rkey', 'r2', 'op', 'create', 'kind', 'reply', 'subject', 'did:plc:me'),
	jsonb_build_object('at', now(), 'made', now(), 'actor', 'did:plc:troll', 'collection', 'app.bsky.graph.follow',
		'rkey', 'f1', 'op', 'create', 'kind', 'follow', 'subject', 'did:plc:me'),
	jsonb_build_object('at', now() - interval '2 hours', 'made', now() - interval '2 hours', 'actor', 'did:plc:ada',
		'collection', 'app.bsky.feed.post', 'rkey', 'r0', 'op', 'create', 'kind', 'reply', 'subject', 'did:plc:me')
));
insert into simcluster.graph_records (actor, kind, rkey, subject) values ('did:plc:me', 'block', 'b1', 'did:plc:troll');

set role service_role;
create temp table round1 as select simcluster.push_events() as j;
select pg_temp.eq((select string_agg((e ->> 'actor') || '/' || (e ->> 'kind') || '/' || (e ->> 'told'), ' ' order by e ->> 'rkey')
	from round1, jsonb_array_elements(j) e), 'did:plc:bo/post/did:plc:me did:plc:ada/reply/did:plc:me',
	'the reply and the mention, and nothing else');
select pg_temp.eq(jsonb_array_length(simcluster.push_events()), 0, 'nothing twice');

-- Claims.
select pg_temp.eq(simcluster.push_claim(array['announcement:at://x/y/1', 'announcement:at://x/y/1']),
	array['announcement:at://x/y/1'], 'claimed once');
select pg_temp.eq(simcluster.push_claim(array['announcement:at://x/y/1']), '{}'::text[], 'not claimed twice');

-- Results: gone is dropped at once, failures count, success clears them.
reset role;
set role anon;
select simcluster.push_register(:apple, :key, :secret, array['announcements']);
reset role;
set role service_role;
select pg_temp.eq(simcluster.push_results(jsonb_build_array(
	jsonb_build_object('endpoint', :apple, 'ok', false, 'gone', true),
	jsonb_build_object('endpoint', :fcm, 'ok', false, 'gone', false)
)), '{"gone": 1, "dropped": 0}'::jsonb, 'results');
select pg_temp.eq((select count(*) from simcluster.push_subscriptions where endpoint = :apple)::int, 0, 'gone is gone');
select pg_temp.eq((select failures from simcluster.push_subscriptions where endpoint = :fcm), 1, 'a failure counted');
select simcluster.push_results(jsonb_build_array(jsonb_build_object('endpoint', :fcm, 'ok', true, 'gone', false)));
select pg_temp.eq((select failures from simcluster.push_subscriptions where endpoint = :fcm), 0, 'success clears it');
reset role;

-- Moving a subscription keeps its account and kinds.
set role anon;
select pg_temp.eq(simcluster.push_move(:fcm, :secret, :apple, :key, 'newsecretnewsecretnew0'), true, 'moved');
select pg_temp.eq(simcluster.push_status(:apple, 'newsecretnewsecretnew0') ->> 'did', 'did:plc:me', 'kept its account');
select pg_temp.eq(simcluster.push_move(:fcm, :secret, :apple, :key, 'newsecretnewsecretnew0'), false, 'once');

-- Forgetting needs the secret.
select pg_temp.eq(simcluster.push_unregister(:apple, 'wrongsecretwrongsecr'), false, 'not forgotten without its secret');
select pg_temp.eq(simcluster.push_unregister(:apple, 'newsecretnewsecretnew0'), true, 'forgotten');
reset role;

-- ——— Relays from the rooms ———

-- A member's device that wants the rooms, tied to them.
set role anon;
select simcluster.push_register('https://fcm.googleapis.com/fcm/send/bo', :key, :secret, array['rooms']);
reset role;
update simcluster.push_subscriptions set did = 'did:plc:bo' where endpoint = 'https://fcm.googleapis.com/fcm/send/bo';
set role anon;
select simcluster.push_register('https://fcm.googleapis.com/fcm/send/cy', :key, :secret, array['announcements']);
reset role;
update simcluster.push_subscriptions set did = 'did:plc:cy' where endpoint = 'https://fcm.googleapis.com/fcm/send/cy';

-- Anyone can hand one in, only of the right shape, and can read nothing back.
set role anon;
select simcluster.push_relay('aaa.bbb.ccc', '[
	{"ref": "did:plc:ada/3lbcdefghij2a", "to": "did:plc:bo", "why": "mention", "room": "chat", "path": "/chat"},
	{"ref": "did:plc:ada/3lbcdefghij2a", "to": "did:plc:cy", "why": "call", "room": "chat", "path": "/chat"},
	{"ref": "did:plc:ada/3lbcdefghij2a", "to": "did:plc:ada", "why": "mention", "room": "chat", "path": "/chat"}
]'::jsonb);
do $$
declare
	bad jsonb[] := array[
		'[]',
		'[{"ref": "did:plc:ada/3lbcdefghij2a", "to": "did:plc:bo", "why": "liked", "room": "chat", "path": "/chat"}]',
		'[{"ref": "did:plc:ada/3lbcdefghij2a", "to": "did:plc:bo", "why": "mention", "room": "chat", "path": "//evil.example"}]',
		'[{"ref": "did:plc:ada/3lbcdefghij2a", "to": "did:plc:bo", "why": "mention", "room": "chat", "path": "https://evil.example"}]',
		'[{"ref": "did:plc:ada/3lbcdefghij2a", "to": "nobody", "why": "mention", "room": "chat", "path": "/chat"}]',
		'[{"ref": "3lbcdefghij2a", "to": "did:plc:bo", "why": "mention", "room": "chat", "path": "/chat"}]',
		'[{"ref": "did:plc:ada/3lbcdefghij2a", "to": "did:plc:bo", "why": "mention", "room": "chat", "path": "/chat words"}]'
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
	begin
		perform simcluster.push_relay('not a token', '[{"ref": "did:plc:ada/3lbcdefghij2a", "to": "did:plc:bo", "why": "mention", "room": "chat", "path": "/chat"}]');
		raise exception 'FAIL took a proof that is not a token';
	exception when invalid_parameter_value then null;
	end;
	begin
		perform count(*) from simcluster.push_relays;
		raise exception 'FAIL read the relays with the public key';
	exception when insufficient_privilege then null;
	end;
end $$;
reset role;

-- The consumer takes them, once.
set role service_role;
select pg_temp.eq(jsonb_array_length(simcluster.push_relays_take(10)), 1, 'one relay waiting');
select pg_temp.eq(simcluster.push_relays_take(10), '[]'::jsonb, 'taken once');

-- Once the proof holds: only someone whose device wants the rooms, never the writer, once.
select pg_temp.eq(simcluster.push_relay_claim('did:plc:ada', '[
	{"ref": "did:plc:ada/3lbcdefghij2a", "to": "did:plc:bo", "why": "mention", "room": "chat", "path": "/chat"},
	{"ref": "did:plc:ada/3lbcdefghij2a", "to": "did:plc:cy", "why": "call", "room": "chat", "path": "/chat"},
	{"ref": "did:plc:ada/3lbcdefghij2a", "to": "did:plc:ada", "why": "mention", "room": "chat", "path": "/chat"}
]'::jsonb), '[{"ref": "did:plc:ada/3lbcdefghij2a", "to": "did:plc:bo", "why": "mention", "room": "chat", "path": "/chat"}]'::jsonb,
	'only bo, who wants the rooms');
select pg_temp.eq(simcluster.push_relay_claim('did:plc:ada',
	'[{"ref": "did:plc:ada/3lbcdefghij2a", "to": "did:plc:bo", "why": "mention", "room": "chat", "path": "/chat"}]'::jsonb),
	'[]'::jsonb, 'the same write tells bo once');
select pg_temp.eq(simcluster.push_relay_claim('did:plc:eve',
	'[{"ref": "did:plc:ada/3lbcdefghij2b", "to": "did:plc:bo", "why": "mention", "room": "chat", "path": "/chat"}]'::jsonb),
	'[]'::jsonb, 'not a write of someone else''s');
reset role;
insert into simcluster.graph_records (actor, kind, rkey, subject) values ('did:plc:bo', 'block', 'b9', 'did:plc:mal');
set role service_role;
select pg_temp.eq(simcluster.push_relay_claim('did:plc:mal',
	'[{"ref": "did:plc:mal/3lbcdefghij2c", "to": "did:plc:bo", "why": "mention", "room": "chat", "path": "/chat"}]'::jsonb),
	'[]'::jsonb, 'not from someone bo blocks');

-- Ten a person an hour from one writer.
do $$
declare
	n integer := 0;
	i integer;
begin
	for i in 1..12 loop
		n := n + jsonb_array_length(simcluster.push_relay_claim('did:plc:ada', jsonb_build_array(jsonb_build_object(
			'ref', 'did:plc:ada/3lbcdefghk' || lpad(i::text, 3, '0'), 'to', 'did:plc:bo', 'why', 'mention',
			'room', 'chat', 'path', '/chat'))));
	end loop;
	-- One already went above, so nine more.
	if n <> 9 then raise exception 'FAIL ten an hour: % more went', n; end if;
end $$;
reset role;

\o
\echo 'push: all checks passed'
