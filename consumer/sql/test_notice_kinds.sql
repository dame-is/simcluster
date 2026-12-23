-- Checks 007_notice_kinds.sql against a local Postgres, on a fresh database
-- with 001, 004 and 006 loaded. Not for Supabase. test_push.sql and
-- test_dm.sql should pass with 007 loaded as well.
--
--   createdb sc_kinds
--   psql -d sc_kinds -f consumer/sql/roles.sql
--   psql -v ON_ERROR_STOP=1 -d sc_kinds -f consumer/sql/001_simcluster.sql \
--     -f consumer/sql/004_push.sql -f consumer/sql/006_dm.sql \
--     -f consumer/sql/007_notice_kinds.sql -f consumer/sql/test_notice_kinds.sql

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

-- One item of a relay, about someone or (with nobody to tell) news of a room.
create or replace function pg_temp.about(p_from text, p_to text, p_rkey text, p_why text default 'mention', p_room text default 'chat')
returns jsonb language sql as $$
	select jsonb_build_object('ref', p_from || '/' || p_rkey, 'to', p_to, 'why', p_why, 'room', p_room, 'path', '/' || p_room);
$$;
create or replace function pg_temp.news(p_room text default 'chat')
returns jsonb language sql as $$
	select jsonb_build_object('why', 'news', 'room', p_room);
$$;
create or replace function pg_temp.said(p_from text, variadic p_items jsonb[])
returns integer language sql as $$
	select jsonb_array_length(simcluster.push_relay_claim(p_from, to_jsonb(p_items)));
$$;
-- What waits for someone, by message or on their devices: the rooms with something new.
create or replace function pg_temp.new_for(p_did text, p_via text default 'dm')
returns text[] language sql as $$
	select rooms from simcluster.room_news where did = p_did and via = p_via and every = 'hour' and since is not null;
$$;
-- As if this long had passed since it was put down, and since they were told.
create or replace function pg_temp.later(p_did text, p_by interval)
returns void language sql as $$
	update simcluster.room_news set since = since - p_by, told_at = told_at - p_by where did = p_did;
$$;

\set key '''BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM'''
\set secret '''tBHItJI5svbpez7KI4CCXg'''

-- ——— What a browser can do ———

insert into simcluster.dm_sender (handle) values ('news.example.com');
set role anon;
select simcluster.dm_ask('aaa.bbb.ccc', array['mentions', 'room:chat', 'room:attic', 'bluesky']) as ticket \gset
select pg_temp.eq(
	simcluster.push_register('https://fcm.googleapis.com/fcm/send/di', :key, :secret,
		array['replies', 'room:arcade', 'bluesky', 'room:attic']) -> 'kinds',
	'["bluesky", "replies", "room:arcade"]'::jsonb, 'a device takes the finer kinds, and only those there are');
select simcluster.push_relay('aaa.bbb.ccc', '[
	{"ref": "did:plc:ada/3lbcdefghij2a", "to": "did:plc:bo", "why": "answer-reply", "room": "icebreakers", "path": "/icebreakers?q=x"},
	{"ref": "did:plc:ada/3lbcdefghij2a", "why": "news", "room": "icebreakers", "to": "did:plc:bo", "text": "Hello"},
	{"why": "here", "text": "Hello"}
]');
do $$
declare
	b jsonb;
begin
	foreach b in array array[
		'[{"why": "news", "room": "attic"}]',
		'[{"why": "news"}]',
		'[{"ref": "did:plc:ada/3lbcdefghij2a", "why": "mention", "room": "chat", "path": "/chat"}]',
		'[{"ref": "did:plc:ada/3lbcdefghij2a", "to": "did:plc:bo", "why": "mention", "room": "arcade", "path": "/arcade"}]',
		'[{}]'
	]::jsonb[] loop
		begin
			perform simcluster.push_relay('aaa.bbb.ccc', b);
			raise exception 'FAIL took a relay it should not: %', b;
		exception when invalid_parameter_value then null;
		end;
	end loop;
	begin
		perform count(*) from simcluster.room_news;
		raise exception 'FAIL read what is new with the public key';
	exception when insufficient_privilege then null;
	end;
	begin
		perform simcluster.room_news_seen('did:plc:bo');
		raise exception 'FAIL cleared what is new for someone with the public key';
	exception when insufficient_privilege then null;
	end;
	begin
		perform simcluster.room_news_take('dm');
		raise exception 'FAIL took what is new with the public key';
	exception when insufficient_privilege then null;
	end;
end $$;
reset role;

set role service_role;
select pg_temp.eq((select kinds from simcluster.dm_asks where ticket = :'ticket'), array['mentions', 'room:chat'], 'messages take the finer kinds, but not a device''s');
select pg_temp.eq(simcluster.push_relays_take(10) -> 0 -> 'items', '[
	{"ref": "did:plc:ada/3lbcdefghij2a", "to": "did:plc:bo", "why": "answer-reply", "room": "icebreakers", "path": "/icebreakers?q=x"},
	{"why": "news", "room": "icebreakers"},
	{"why": "here"}
]'::jsonb, 'only what each needs is kept');

-- ——— About them ———

-- Bo has mentions by message, Cy the lot as it was chosen before, and Di replies on a device.
select simcluster.dm_choose('did:plc:bo', array['mentions']);
select simcluster.dm_choose('did:plc:cy', array['rooms']);
select simcluster.dm_stands('did:plc:bo', 'ok', 'convo1');
select simcluster.dm_stands('did:plc:cy', 'ok', 'convo2');
reset role;
update simcluster.push_subscriptions set did = 'did:plc:di' where endpoint like '%/di';
set role service_role;
create temp table want (rkey text, why text, bo integer, cy integer, di integer);
insert into want values
	('3lbcdefghij2b', 'call', 1, 1, 0), ('3lbcdefghij2c', 'mention', 1, 1, 0),
	('3lbcdefghij2d', 'reply', 0, 1, 1), ('3lbcdefghij2e', 'thread-reply', 0, 1, 1),
	('3lbcdefghij2f', 'answer-reply', 0, 1, 1), ('3lbcdefghij2g', 'comment', 0, 1, 0);
select pg_temp.eq(pg_temp.said('did:plc:ada', pg_temp.about('did:plc:ada', 'did:plc:bo', rkey, why)), bo, 'mentions alone: ' || why),
	pg_temp.eq(pg_temp.said('did:plc:ada', pg_temp.about('did:plc:ada', 'did:plc:cy', rkey, why)), cy, 'all of them: ' || why),
	pg_temp.eq(pg_temp.said('did:plc:ada', pg_temp.about('did:plc:ada', 'did:plc:di', rkey, why)), di, 'replies alone: ' || why)
from want;
select pg_temp.eq((select count(*) from simcluster.dm_queue where did = 'did:plc:bo'), 2::bigint, 'and only those wait for them');
select pg_temp.eq((select count(*) from simcluster.dm_queue where did = 'did:plc:cy'), 6::bigint, 'all of them wait for whoever has them all');

-- Fewer kinds drops what waited of the rest.
select simcluster.dm_choose('did:plc:cy', array['comments', 'announcements']);
select pg_temp.eq((select array_agg(item ->> 'why') from simcluster.dm_queue where did = 'did:plc:cy'), array['comment'], 'what waited of a kind they dropped goes');
select simcluster.dm_choose('did:plc:cy', '{}');
reset role;
delete from simcluster.dm_queue where did is not null;
update simcluster.dm_people set sent_at = null where did is not null;

-- ——— Everything in a room ———

set role service_role;
select simcluster.dm_choose('did:plc:bo', array['mentions', 'room:chat', 'room:polls']);
select pg_temp.eq(pg_temp.said('did:plc:ada', pg_temp.news()), 0, 'nobody to tell by name');
select pg_temp.eq(pg_temp.new_for('did:plc:bo'), array['chat'], 'the room has something new for whoever asked');
select pg_temp.eq((select to_jsonb(n) - 'since' from simcluster.room_news as n), '{"did": "did:plc:bo", "via": "dm", "every": "hour", "about": {}, "rooms": ["chat"], "told_at": null}'::jsonb, 'and that is all that is kept');
select pg_temp.said('did:plc:cy', pg_temp.news(), pg_temp.news('polls'));
select pg_temp.said('did:plc:cy', pg_temp.news('arcade'));
select pg_temp.eq(pg_temp.new_for('did:plc:bo'), array['chat', 'polls'], 'each room once, and only those asked for');
select pg_temp.eq(pg_temp.new_for('did:plc:di', 'push'), array['arcade'], 'on a device as well');
select pg_temp.eq(simcluster.dm_take(10), '[]'::jsonb, 'it waits a quarter of an hour');
select pg_temp.later('did:plc:bo', '16 minutes');
select pg_temp.later('did:plc:di', '16 minutes');
select pg_temp.eq(simcluster.dm_take(10) -> 0 -> 'items', '[{"kind": "news", "rooms": ["chat", "polls"]}]'::jsonb, 'then goes as one');
select pg_temp.eq((select jsonb_agg(t) from simcluster.room_news_take('push') as t), '[{"did": "did:plc:di", "every": "hour", "rooms": ["arcade"], "about": {}}]'::jsonb, 'to a device its own way');
select pg_temp.eq((select count(*) from simcluster.room_news_take('push')), 0::bigint, 'taken once');

-- Once an hour, and one message with whatever else is waiting.
reset role;
update simcluster.dm_people set sent_at = null where did is not null;
set role service_role;
select pg_temp.said('did:plc:ada', pg_temp.news());
select pg_temp.later('did:plc:bo', '40 minutes');
select pg_temp.eq(simcluster.dm_take(10), '[]'::jsonb, 'not twice in an hour');
select pg_temp.said('did:plc:ada', pg_temp.about('did:plc:ada', 'did:plc:bo', '3lbcdefghij3f', 'call'));
select pg_temp.later('did:plc:bo', '21 minutes');
select pg_temp.eq(simcluster.dm_take(10) -> 0 -> 'items' -> 1, '{"kind": "news", "rooms": ["chat"]}'::jsonb, 'with the call');

-- Not the writer, not someone blocked, and not someone the same line has told already.
reset role;
insert into simcluster.graph_records (actor, kind, rkey, subject) values ('did:plc:bo', 'block', 'b1', 'did:plc:mal');
set role service_role;
select pg_temp.said('did:plc:bo', pg_temp.news());
select pg_temp.said('did:plc:mal', pg_temp.news());
select pg_temp.eq(pg_temp.said('did:plc:ada', pg_temp.news(), pg_temp.about('did:plc:ada', 'did:plc:bo', '3lbcdefghij3i')), 1, 'told by name');
select pg_temp.eq(pg_temp.new_for('did:plc:bo'), null::text[], 'and not of the room as well');

-- Someone who has been on the site since is told nothing of the rooms, but still of a mention.
select pg_temp.said('did:plc:ada', pg_temp.news());
select pg_temp.eq(pg_temp.new_for('did:plc:bo'), array['chat'], 'something new');
select pg_temp.said('did:plc:bo', '{"why": "here"}'::jsonb);
select pg_temp.eq(pg_temp.new_for('did:plc:bo'), null::text[], 'not to someone who has been here since');
select pg_temp.eq((select count(*) from simcluster.dm_queue where did = 'did:plc:bo'), 1::bigint, 'the mention still goes');

-- What they stop wanting isn't sent, and STOP clears it all.
select pg_temp.said('did:plc:ada', pg_temp.news(), pg_temp.news('polls'));
select simcluster.dm_choose('did:plc:bo', array['room:polls']);
select pg_temp.later('did:plc:bo', '61 minutes');
select pg_temp.eq((select rooms from simcluster.room_news_take('dm')), array['polls'], 'only the rooms they still want');
select pg_temp.said('did:plc:ada', pg_temp.news('polls'));
select simcluster.dm_stands('did:plc:bo', 'stopped', null, now());
select pg_temp.eq((select count(*) from simcluster.room_news where via = 'dm'), 0::bigint, 'nothing after STOP');
select pg_temp.said('did:plc:ada', pg_temp.news('polls'));
select pg_temp.eq((select count(*) from simcluster.room_news where via = 'dm'), 0::bigint, 'and nothing put down');

-- An old row goes.
select pg_temp.later('did:plc:di', '61 minutes');
select simcluster.room_news_take('push');
select pg_temp.eq((select count(*) from simcluster.room_news), 0::bigint, 'nothing is kept once it is done with');

-- ——— Digests ———

-- 23 December 2026 is a Wednesday, and the 25th a Friday.
select pg_temp.eq(simcluster.digest_time(every, now), want, every || ' at ' || now) from (values
	('day', timestamptz '2026-12-23 15:59Z', timestamptz '2026-12-22 16:00Z'),
	('day', '2026-12-23 16:00Z', '2026-12-23 16:00Z'),
	('week', '2026-12-25 15:59Z', '2026-12-18 16:00Z'),
	('week', '2026-12-25 16:00Z', '2026-12-25 16:00Z'),
	('week', '2026-12-31 23:00Z', '2026-12-25 16:00Z')
) as t (every, now, want);

-- Bo has mentions and a weekly digest by message, with everything in the Arcade; Di replies and a daily one on a device.
select simcluster.dm_choose('did:plc:bo', '{}');
select simcluster.dm_choose('did:plc:bo', array['mentions', 'room:arcade', 'digest:weekly']);
select simcluster.dm_stands('did:plc:bo', 'ok', 'convo1');
reset role;
update simcluster.push_subscriptions set kinds = array['replies', 'digest:daily'] where did = 'did:plc:di';
delete from simcluster.dm_queue where did is not null;
create function pg_temp.missed(p_did text) returns jsonb language sql as $$
	select jsonb_build_object('every', every, 'rooms', rooms, 'about', about) from simcluster.room_news
	where did = p_did and every <> 'hour' and since is not null;
$$;
-- As if the first of it was put down then.
create function pg_temp.since(p_did text, p_at timestamptz) returns void language sql as $$
	update simcluster.room_news set since = p_at, told_at = null where did = p_did and every <> 'hour';
$$;
create function pg_temp.took(p_via text, p_at timestamptz) returns jsonb language sql as $$
	select coalesce(jsonb_agg(t), '[]') from simcluster.room_news_take(p_via, 100, p_at) as t where every <> 'hour';
$$;
set role service_role;
select pg_temp.eq(pg_temp.said('did:plc:ada', pg_temp.news(), pg_temp.about('did:plc:ada', 'did:plc:bo', '3lbcdefghij4a', 'reply')), 0, 'a reply isn''t told of now');
select pg_temp.eq(pg_temp.missed('did:plc:bo'), '{"every": "week", "rooms": ["chat"], "about": {"replies": 1}}'::jsonb, 'but counts');
select pg_temp.eq(pg_temp.said('did:plc:ada', pg_temp.about('did:plc:ada', 'did:plc:bo', '3lbcdefghij4a', 'reply')), 0, 'sent again');
select pg_temp.said('did:plc:cy', pg_temp.news('polls'), pg_temp.about('did:plc:cy', 'did:plc:bo', '3lbcdefghij4b', 'answer-reply'));
select pg_temp.said('did:plc:cy', pg_temp.about('did:plc:cy', 'did:plc:bo', '3lbcdefghij4c', 'comment'), pg_temp.news('arcade'));
select pg_temp.eq(pg_temp.said('did:plc:cy', pg_temp.about('did:plc:cy', 'did:plc:bo', '3lbcdefghij4d', 'mention')), 1, 'a mention is told of now');
select pg_temp.eq(pg_temp.missed('did:plc:bo'), '{"every": "week", "rooms": ["chat", "polls"], "about": {"replies": 2, "comments": 1}}'::jsonb,
	'each counts once, and not what they are told of anyway');
select pg_temp.eq(pg_temp.new_for('did:plc:bo'), array['arcade'], 'which goes its own way');
select pg_temp.eq(pg_temp.missed('did:plc:di'), '{"every": "day", "rooms": ["arcade", "chat", "polls"], "about": {}}'::jsonb, 'on a device as well');
select pg_temp.said('did:plc:mal', pg_temp.news('photos'), pg_temp.about('did:plc:mal', 'did:plc:bo', '3lbcdefghij4e', 'reply'));
select pg_temp.eq(pg_temp.missed('did:plc:bo') -> 'rooms', '["chat", "polls"]'::jsonb, 'not from someone blocked');

-- When they go.
select pg_temp.since('did:plc:bo', '2026-12-24 17:00Z');
select pg_temp.eq(pg_temp.took('dm', '2026-12-25 16:01Z'), '[]'::jsonb, 'not to someone who was here in the last day');
select pg_temp.since('did:plc:bo', '2026-12-24 15:00Z');
select pg_temp.eq(pg_temp.took('dm', '2026-12-25 15:59Z'), '[]'::jsonb, 'not before its time');
select pg_temp.eq(pg_temp.took('dm', '2026-12-25 19:01Z'), '[]'::jsonb, 'nor long after it');
select pg_temp.eq(pg_temp.took('dm', '2026-12-25 16:01Z'),
	'[{"did": "did:plc:bo", "every": "week", "rooms": ["chat", "polls"], "about": {"replies": 2, "comments": 1}}]'::jsonb, 'on Friday');
select pg_temp.eq(pg_temp.took('dm', '2026-12-25 16:02Z'), '[]'::jsonb, 'once');
select pg_temp.since('did:plc:di', '2026-12-23 05:00Z');
select pg_temp.eq(pg_temp.took('push', '2026-12-23 16:01Z'), '[]'::jsonb, 'a daily one needs half a day');
select pg_temp.eq(jsonb_array_length(pg_temp.took('push', '2026-12-24 16:01Z')), 1, 'and goes the next day');

-- Seen, changed or stopped, there is nothing to send.
select pg_temp.said('did:plc:ada', pg_temp.news());
select pg_temp.said('did:plc:bo', '{"why": "here"}'::jsonb);
select pg_temp.eq(pg_temp.missed('did:plc:bo'), null::jsonb, 'nothing for someone who has been here since');
select pg_temp.said('did:plc:ada', pg_temp.news());
select simcluster.dm_choose('did:plc:bo', array['mentions', 'digest:daily']);
select pg_temp.eq(pg_temp.missed('did:plc:bo'), null::jsonb, 'changing how often starts it again');
select pg_temp.said('did:plc:ada', pg_temp.news());
-- With the clock stopped at a digest's time, it goes in a message with the rest.
reset role;
create or replace function simcluster.digest_time(p_every text, p_now timestamptz) returns timestamptz language sql immutable set search_path = '' as 'select p_now';
update simcluster.dm_people set sent_at = null where did is not null;
delete from simcluster.dm_queue where did is not null;
set role service_role;
select pg_temp.since('did:plc:bo', now() - interval '13 hours');
select pg_temp.eq(simcluster.dm_take(10) -> 0 -> 'items', '[{"kind": "news", "every": "day", "rooms": ["chat"], "about": {}}]'::jsonb, 'by message');
select pg_temp.said('did:plc:ada', pg_temp.news());
select simcluster.dm_stands('did:plc:bo', 'stopped', null, now());
select pg_temp.eq(pg_temp.missed('did:plc:bo'), null::jsonb, 'nothing after STOP');
reset role;

\o
\echo 'kinds: all checks passed'
