-- Checks 008_reports.sql against a local Postgres, on a fresh database with
-- 001, 004, 006 and 007 loaded. Not for Supabase. test_push.sql, test_dm.sql
-- and test_notice_kinds.sql should pass with 008 loaded as well.
--
--   createdb sc_reports
--   psql -d sc_reports -f consumer/sql/roles.sql
--   psql -v ON_ERROR_STOP=1 -d sc_reports -f consumer/sql/001_simcluster.sql \
--     -f consumer/sql/004_push.sql -f consumer/sql/006_dm.sql \
--     -f consumer/sql/007_notice_kinds.sql -f consumer/sql/008_reports.sql \
--     -f consumer/sql/test_reports.sql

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

-- What a reporter's browser hands over for one moderator, and what is claimed of it.
create or replace function pg_temp.report(p_from text, p_to text, p_rkey text, p_room text default 'chat')
returns jsonb language sql as $$
	select jsonb_build_object('ref', p_from || '/' || p_rkey, 'to', p_to, 'why', 'report', 'room', p_room, 'path', '/backroom');
$$;
create or replace function pg_temp.said(p_from text, variadic p_items jsonb[])
returns jsonb language sql as $$
	select simcluster.push_relay_claim(p_from, to_jsonb(p_items));
$$;
create or replace function pg_temp.waits(p_did text)
returns jsonb language sql as $$
	select coalesce(jsonb_agg(item order by id), '[]') from simcluster.dm_queue where did = p_did;
$$;

\set key '''BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM'''
\set secret '''tBHItJI5svbpez7KI4CCXg'''

-- ——— What a browser can do ———

insert into simcluster.dm_sender (handle) values ('news.example.com');
set role anon;
select simcluster.dm_ask('aaa.bbb.ccc', array['reports', 'mentions', 'complaints']) as ticket \gset
select pg_temp.eq(
	simcluster.push_register('https://fcm.googleapis.com/fcm/send/di', :key, :secret, array['reports', 'complaints']) -> 'kinds',
	'["reports"]'::jsonb, 'a device takes reports');
select simcluster.push_relay('aaa.bbb.ccc', jsonb_build_array(
	pg_temp.report('did:plc:ada', 'did:plc:bo', '3lbcdefghij2a', 'photos') || '{"text": "Hello", "subject": "did:plc:mal"}'
));
do $$
declare
	b jsonb;
begin
	foreach b in array array[
		-- Not a room, not the back room, nobody to tell, and a report where a mention would do.
		pg_temp.report('did:plc:ada', 'did:plc:bo', '3lbcdefghij2a', 'attic'),
		pg_temp.report('did:plc:ada', 'did:plc:bo', '3lbcdefghij2a') || '{"path": "/chat"}',
		pg_temp.report('did:plc:ada', 'did:plc:bo', '3lbcdefghij2a') - 'to',
		pg_temp.report('did:plc:ada', 'did:plc:bo', '3lbcdefghij2a', 'photos') || '{"why": "mention"}'
	] loop
		begin
			perform simcluster.push_relay('aaa.bbb.ccc', jsonb_build_array(b));
			raise exception 'FAIL took a report it should not: %', b;
		exception when invalid_parameter_value then null;
		end;
	end loop;
	begin
		perform simcluster.push_relay_claim('did:plc:ada', '[]');
		raise exception 'FAIL claimed with the public key';
	exception when insufficient_privilege then null;
	end;
	begin
		perform simcluster.notice_wanted('{}', 'report');
		raise exception 'FAIL a replaced function can be called with the public key';
	exception when insufficient_privilege then null;
	end;
end $$;
reset role;

set role service_role;
select pg_temp.eq((select kinds from simcluster.dm_asks where ticket = :'ticket'), array['mentions', 'reports'], 'messages take them too');
select pg_temp.eq(simcluster.push_relays_take(10) -> 0 -> 'items',
	jsonb_build_array(pg_temp.report('did:plc:ada', 'did:plc:bo', '3lbcdefghij2a', 'photos')), 'what it was about isn''t kept');

-- ——— Who is told ———

-- Bo asked for reports by message, Cy for everything about them, and Di for reports on a device.
select simcluster.dm_choose('did:plc:bo', array['reports']);
select simcluster.dm_choose('did:plc:cy', array['rooms']);
select simcluster.dm_stands('did:plc:bo', 'ok', 'convo1');
select simcluster.dm_stands('did:plc:cy', 'ok', 'convo2');
reset role;
update simcluster.push_subscriptions set did = 'did:plc:di' where endpoint like '%/di';
set role service_role;
select pg_temp.eq(jsonb_array_length(pg_temp.said('did:plc:ada',
	pg_temp.report('did:plc:ada', 'did:plc:bo', '3lbcdefghij2b'),
	pg_temp.report('did:plc:ada', 'did:plc:cy', '3lbcdefghij2b'),
	pg_temp.report('did:plc:ada', 'did:plc:di', '3lbcdefghij2b'))), 2, 'whoever asked for them, and not everything about them');
select pg_temp.eq(pg_temp.waits('did:plc:bo'), '[{"why": "report", "room": "chat", "path": "/backroom"}]'::jsonb,
	'nothing of who reported it waits with it');
select pg_temp.eq(pg_temp.waits('did:plc:cy'), '[]'::jsonb, 'rooms doesn''t take them in');
select pg_temp.eq(pg_temp.said('did:plc:ada', pg_temp.report('did:plc:ada', 'did:plc:bo', '3lbcdefghij2b')), '[]'::jsonb, 'once each');
select pg_temp.eq(pg_temp.said('did:plc:bo', pg_temp.report('did:plc:bo', 'did:plc:bo', '3lbcdefghij2c')), '[]'::jsonb, 'not whoever reported it');

-- Writing in the rooms clears what was waiting about them there, and not a report.
select simcluster.dm_choose('did:plc:bo', array['mentions', 'reports']);
select pg_temp.said('did:plc:ada', '{"ref": "did:plc:ada/3lbcdefghij2d", "to": "did:plc:bo", "why": "mention", "room": "chat", "path": "/chat"}');
select pg_temp.eq(jsonb_array_length(pg_temp.waits('did:plc:bo')), 2, 'both wait');
select pg_temp.said('did:plc:bo', '{"why": "news", "room": "chat"}');
select pg_temp.eq(pg_temp.waits('did:plc:bo') -> 0 ->> 'why', 'report', 'the report still does');
select pg_temp.eq(jsonb_array_length(pg_temp.waits('did:plc:bo')), 1, 'the mention doesn''t');

-- It goes in a message, and stops when they no longer want them.
reset role;
update simcluster.dm_queue set due_at = now() where did is not null;
set role service_role;
select pg_temp.eq(simcluster.dm_take(10) -> 0 -> 'items', '[{"why": "report", "kind": "rooms", "path": "/backroom", "room": "chat"}]'::jsonb, 'taken to send');
select pg_temp.said('did:plc:ada', pg_temp.report('did:plc:ada', 'did:plc:bo', '3lbcdefghij2e'));
select simcluster.dm_choose('did:plc:bo', array['rooms']);
select pg_temp.eq(pg_temp.waits('did:plc:bo'), '[]'::jsonb, 'dropped with the kind');

-- A block between them keeps a mention back, and not a report.
reset role;
insert into simcluster.graph_records (actor, kind, rkey, subject) values
	('did:plc:bo', 'block', 'b1', 'did:plc:mal'), ('did:plc:mal', 'block', 'b2', 'did:plc:di');
set role service_role;
select simcluster.dm_choose('did:plc:bo', array['mentions', 'reports']);
select pg_temp.eq(pg_temp.said('did:plc:mal', '{"ref": "did:plc:mal/3lbcdefghij2f", "to": "did:plc:bo", "why": "mention", "room": "chat", "path": "/chat"}'), '[]'::jsonb, 'a mention from someone blocked');
select pg_temp.eq(jsonb_array_length(pg_temp.said('did:plc:mal',
	pg_temp.report('did:plc:mal', 'did:plc:bo', '3lbcdefghij2g'), pg_temp.report('did:plc:mal', 'did:plc:di', '3lbcdefghij2g'))), 2, 'a report, whoever blocked whom');

-- Ten from one person in an hour, as with anything else.
select pg_temp.said('did:plc:eve', pg_temp.report('did:plc:eve', 'did:plc:bo', '3lbcdefghi' || lpad(n::text, 3, '0'))) from generate_series(1, 12) as n;
select pg_temp.eq((select count(*) from simcluster.push_sent where key like 'relay:did:plc:eve/%'), 10::bigint, 'ten an hour from one person');

-- ——— Digests ———

-- Someone who has a digest and hasn't asked for reports isn't told of one there.
select simcluster.dm_choose('did:plc:cy', array['digest:daily']);
select pg_temp.eq(pg_temp.said('did:plc:ada', pg_temp.report('did:plc:ada', 'did:plc:cy', '3lbcdefghij3a')), '[]'::jsonb, 'not claimed for a digest');
-- Nor is someone who has them one way and a digest the other.
reset role;
update simcluster.push_subscriptions set kinds = array['digest:daily'], did = 'did:plc:bo' where endpoint like '%/di';
set role service_role;
select pg_temp.said('did:plc:ada', pg_temp.report('did:plc:ada', 'did:plc:bo', '3lbcdefghij3b'));
select pg_temp.eq((select count(*) from simcluster.room_news where about ? 'reports'), 0::bigint, 'and not counted in one');
reset role;

\o
\echo 'reports: all checks passed'
