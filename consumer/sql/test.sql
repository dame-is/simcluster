-- Checks 001_simcluster.sql against a local Postgres. Not for Supabase:
-- it makes the three roles Supabase has, loads the schema into a scratch
-- database and fails at the first thing that is wrong.
--
--   createdb sc_test
--   psql -d sc_test -f consumer/sql/roles.sql
--   psql -v ON_ERROR_STOP=1 -d sc_test -f consumer/sql/001_simcluster.sql
--   psql -v ON_ERROR_STOP=1 -d sc_test -f consumer/sql/test.sql
--
-- consumer/README.md has a one-line version.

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

-- Members: alice and bob (simcluster), cara (simcluster-friends), and dan,
-- who is in the saved graph but no longer labelled.
select simcluster.seed_accounts('[
	{"did":"did:plc:alice","handle":"alice.test","graph_label":"simcluster","community":"A","subgroup":"A1","graph_index":0},
	{"did":"did:plc:bob","handle":"bob.test","graph_label":"simcluster","community":"A","subgroup":"A2","graph_index":1},
	{"did":"did:plc:cara","handle":"cara.test","graph_label":"simcluster-friends","community":"B","subgroup":"B","graph_index":2},
	{"did":"did:plc:dan","handle":"dan.test","graph_label":"simcluster-friends","community":"B","subgroup":"B","graph_index":3}
]'::jsonb);

select pg_temp.eq(
	(simcluster.set_labels('[
		{"uri":"did:plc:alice","val":"simcluster","cts":"2026-12-18T16:00:00Z"},
		{"uri":"did:plc:bob","val":"simcluster","cts":"2026-12-18T16:01:00Z"},
		{"uri":"did:plc:cara","val":"simcluster-friends","cts":"2026-12-18T16:02:00Z"},
		{"uri":"did:plc:alice","val":"phd","cts":"2026-12-18T16:00:00Z"},
		{"uri":"at://did:plc:bob/app.bsky.feed.post/1","val":"simcluster","cts":"2026-12-18T16:00:00Z"}
	]'::jsonb, '100', true) ->> 'added')::int, 3, 'labels added');

select pg_temp.eq((select count(*) from simcluster.accounts where member)::int, 3, 'members');
select pg_temp.eq((select label from simcluster.accounts where did = 'did:plc:cara'), 'simcluster-friends', 'label column');
select pg_temp.eq(
	(select count(*) from simcluster.membership where did = 'did:plc:dan' and change = 'removed' and source = 'reconcile')::int,
	1, 'graph account without a label is noticed as gone');
select pg_temp.eq(
	(select at from simcluster.membership where did = 'did:plc:alice' and change = 'added'),
	'2026-12-18T16:00:00Z'::timestamptz, 'join time is the label''s');
select pg_temp.eq((select labels_cursor from simcluster.status), '100', 'labels cursor');

-- The same labels again change nothing.
select pg_temp.eq(
	(simcluster.set_labels('[{"uri":"did:plc:alice","val":"simcluster","cts":"2026-12-18T16:00:00Z"}]'::jsonb) ->> 'added')::int,
	0, 'labels again');
select pg_temp.eq((select count(*) from simcluster.membership)::int, 4, 'no duplicate membership rows');

-- A new member, then bob's label negated.
select simcluster.set_labels('[
	{"uri":"did:plc:eve","val":"simcluster-friends","cts":"2026-12-20T10:00:00Z"},
	{"uri":"did:plc:bob","val":"simcluster","cts":"2026-12-18T16:01:00Z"},
	{"uri":"did:plc:bob","val":"simcluster","neg":true,"cts":"2026-12-20T11:00:00Z"}
]'::jsonb, '200');
select pg_temp.eq((select member from simcluster.accounts where did = 'did:plc:bob'), false, 'bob left');
select pg_temp.eq((select member from simcluster.accounts where did = 'did:plc:eve'), true, 'eve joined');
select pg_temp.eq((select community from simcluster.accounts where did = 'did:plc:eve'), null::text, 'eve has no place on the map');
select pg_temp.eq(
	(select at from simcluster.membership where did = 'did:plc:bob' and change = 'removed'),
	'2026-12-20T11:00:00Z'::timestamptz, 'leave time is the negation''s');

-- A full read without cara's label takes it away.
select simcluster.set_labels('[
	{"uri":"did:plc:alice","val":"simcluster","cts":"2026-12-18T16:00:00Z"},
	{"uri":"did:plc:eve","val":"simcluster-friends","cts":"2026-12-20T10:00:00Z"}
]'::jsonb, null, true);
select pg_temp.eq((select member from simcluster.accounts where did = 'did:plc:cara'), false, 'missing label removed');
-- Put cara back for what follows.
select simcluster.set_labels('[{"uri":"did:plc:cara","val":"simcluster-friends","cts":"2026-12-20T12:00:00Z"}]'::jsonb);
select pg_temp.eq((select member from simcluster.accounts where did = 'did:plc:cara'), true, 'cara back');

-- ——— The stream ———

-- Times are relative to now, so prune and the 7-day window behave.
create temp table t0 as select date_trunc('minute', now()) - interval '50 minutes' as t;

select pg_temp.eq(simcluster.ingest(
	jsonb_build_array(
		-- alice likes bob's post and an outsider's
		jsonb_build_object('at', (select t from t0), 'made', (select t from t0), 'actor', 'did:plc:alice',
			'collection', 'app.bsky.feed.like', 'rkey', 'l1', 'op', 'create', 'kind', 'like', 'subject', 'did:plc:bob'),
		jsonb_build_object('at', (select t from t0) + interval '1 second', 'actor', 'did:plc:alice',
			'collection', 'app.bsky.feed.like', 'rkey', 'l2', 'op', 'create', 'kind', 'like', 'subject', 'did:plc:stranger'),
		-- alice follows bob and cara, and a stranger
		jsonb_build_object('at', (select t from t0) + interval '2 seconds', 'actor', 'did:plc:alice',
			'collection', 'app.bsky.graph.follow', 'rkey', 'f1', 'op', 'create', 'kind', 'follow', 'subject', 'did:plc:bob'),
		jsonb_build_object('at', (select t from t0) + interval '3 seconds', 'actor', 'did:plc:alice',
			'collection', 'app.bsky.graph.follow', 'rkey', 'f2', 'op', 'create', 'kind', 'follow', 'subject', 'did:plc:cara'),
		jsonb_build_object('at', (select t from t0) + interval '4 seconds', 'actor', 'did:plc:alice',
			'collection', 'app.bsky.graph.follow', 'rkey', 'f3', 'op', 'create', 'kind', 'follow', 'subject', 'did:plc:stranger'),
		-- cara follows alice back, and blocks bob
		jsonb_build_object('at', (select t from t0) + interval '5 seconds', 'actor', 'did:plc:cara',
			'collection', 'app.bsky.graph.follow', 'rkey', 'f4', 'op', 'create', 'kind', 'follow', 'subject', 'did:plc:alice'),
		jsonb_build_object('at', (select t from t0) + interval '6 seconds', 'actor', 'did:plc:cara',
			'collection', 'app.bsky.graph.block', 'rkey', 'b1', 'op', 'create', 'kind', 'block', 'subject', 'did:plc:bob'),
		-- bob replies to alice, quoting cara, mentioning cara and himself
		jsonb_build_object('at', (select t from t0) + interval '7 seconds', 'actor', 'did:plc:bob',
			'collection', 'app.bsky.feed.post', 'rkey', 'p1', 'op', 'create', 'kind', 'reply', 'subject', 'did:plc:alice',
			'quoted', 'did:plc:cara', 'mentions', jsonb_build_array('did:plc:cara')),
		-- a record from some other app
		jsonb_build_object('at', (select t from t0) + interval '8 seconds', 'actor', 'did:plc:eve',
			'collection', 'fm.teal.alpha.feed.play', 'rkey', 'x1', 'op', 'create', 'kind', 'other'),
		-- an old post sent again: kept out of events
		jsonb_build_object('at', (select t from t0) + interval '9 seconds', 'made', '2023-01-01T00:00:00Z', 'actor', 'did:plc:eve',
			'collection', 'app.bsky.feed.post', 'rkey', 'old', 'op', 'create', 'kind', 'post', 'late', true),
		-- a profile edited twice
		jsonb_build_object('at', (select t from t0) + interval '10 seconds', 'actor', 'did:plc:eve',
			'collection', 'app.bsky.actor.profile', 'rkey', 'self', 'op', 'update', 'kind', 'update', 'rev', 'r1'),
		jsonb_build_object('at', (select t from t0) + interval '11 seconds', 'actor', 'did:plc:eve',
			'collection', 'app.bsky.actor.profile', 'rkey', 'self', 'op', 'update', 'kind', 'update', 'rev', 'r2')
	),
	(extract(epoch from (select t from t0) + interval '11 seconds') * 1000000)::bigint
), 11, 'first batch stored');

select pg_temp.eq((select count(*) from simcluster.events where rkey = 'old')::int, 0, 'late post left out');
select pg_temp.eq((select count(*) from simcluster.graph_records where gone_at is null)::int, 4,
	'graph: alice follows bob and cara, cara follows alice and blocks bob (not the stranger)');
select pg_temp.eq((select mentions from simcluster.events where rkey = 'p1'), array['did:plc:cara'], 'mentions array');
select pg_temp.eq(
	(select string_agg(kind || '>' || subject, ',' order by kind) from simcluster.interactions where actor = 'did:plc:bob'),
	'mention>did:plc:cara,quote>did:plc:cara,reply>did:plc:alice', 'a reply that quotes and mentions is three interactions');
select pg_temp.eq(
	(select subject_group from simcluster.interactions where actor = 'did:plc:alice' and subject = 'did:plc:stranger' and kind = 'like'),
	'outside', 'outsider is outside');
select pg_temp.eq((select count(*) from simcluster.flows)::int, 8, 'flows: only interactions between tracked accounts');
select pg_temp.eq((select live_since from simcluster.status), (select t from t0), 'live_since');
select pg_temp.eq((select last_active_at from simcluster.accounts where did = 'did:plc:eve'),
	(select t from t0) + interval '11 seconds', 'last active (the late post does not count)');

-- The same batch again (a replay) stores nothing new.
select pg_temp.eq(simcluster.ingest(
	jsonb_build_array(
		jsonb_build_object('at', (select t from t0) + interval '1 minute', 'actor', 'did:plc:alice',
			'collection', 'app.bsky.feed.like', 'rkey', 'l1', 'op', 'create', 'kind', 'like', 'subject', 'did:plc:bob'),
		jsonb_build_object('at', (select t from t0) + interval '1 minute', 'actor', 'did:plc:eve',
			'collection', 'app.bsky.actor.profile', 'rkey', 'self', 'op', 'update', 'kind', 'update', 'rev', 'r2')
	)
), 0, 'replay stores nothing');

-- Deletes: alice unlikes bob, unfollows bob and the stranger; cara unblocks bob.
select pg_temp.eq(simcluster.ingest(
	jsonb_build_array(
		jsonb_build_object('at', (select t from t0) + interval '2 minutes', 'actor', 'did:plc:alice',
			'collection', 'app.bsky.feed.like', 'rkey', 'l1', 'op', 'delete', 'kind', 'unlike'),
		jsonb_build_object('at', (select t from t0) + interval '2 minutes', 'actor', 'did:plc:alice',
			'collection', 'app.bsky.graph.follow', 'rkey', 'f1', 'op', 'delete', 'kind', 'unfollow'),
		jsonb_build_object('at', (select t from t0) + interval '2 minutes', 'actor', 'did:plc:alice',
			'collection', 'app.bsky.graph.follow', 'rkey', 'f3', 'op', 'delete', 'kind', 'unfollow'),
		jsonb_build_object('at', (select t from t0) + interval '2 minutes', 'actor', 'did:plc:cara',
			'collection', 'app.bsky.graph.block', 'rkey', 'b1', 'op', 'delete', 'kind', 'unblock'),
		-- an unfollow of a record made before the stream and not read yet
		jsonb_build_object('at', (select t from t0) + interval '2 minutes', 'actor', 'did:plc:alice',
			'collection', 'app.bsky.graph.follow', 'rkey', 'f5', 'op', 'delete', 'kind', 'unfollow')
	),
	(extract(epoch from (select t from t0) + interval '2 minutes') * 1000000)::bigint
), 5, 'deletes stored');

select pg_temp.eq((select subject from simcluster.events where rkey = 'l1' and op = 'delete'), 'did:plc:bob', 'unlike knows whose post');
select pg_temp.eq((select subject from simcluster.events where rkey = 'f1' and op = 'delete'), 'did:plc:bob', 'unfollow knows whom');
select pg_temp.eq((select subject from simcluster.events where rkey = 'f3' and op = 'delete'), 'did:plc:stranger',
	'unfollow of an outsider known from last week''s events');
select pg_temp.eq((select gone_at is not null from simcluster.graph_records where rkey = 'f1'), true, 'follow gone');
select pg_temp.eq((select subject from simcluster.graph_records where rkey = 'f3'), null::text, 'tombstone for a record never kept');
select pg_temp.eq((select count(*) from simcluster.graph_records where gone_at is null)::int, 2, 'graph after deletes');
select pg_temp.eq((select count(*) from simcluster.graph_changes)::int, 6, 'graph changes: 4 made, 2 undone (the outsider is not one)');

-- ——— The daily read of follows and blocks ———

-- bob's PDS lists a follow of cara the stream never saw (made 3 days ago)
-- and no longer has a follow of alice that we had (made before the stream).
insert into simcluster.graph_records (actor, kind, rkey, subject, made_at, seen_at)
values ('did:plc:bob', 'follow', 'old1', 'did:plc:alice', now() - interval '30 days', now() - interval '20 days');
select pg_temp.eq(
	simcluster.reconcile_graph('did:plc:bob',
		jsonb_build_array(
			jsonb_build_object('kind', 'follow', 'rkey', 'f9', 'subject', 'did:plc:cara', 'made', now() - interval '3 days'),
			jsonb_build_object('kind', 'follow', 'rkey', 'f10', 'subject', 'did:plc:stranger', 'made', now() - interval '3 days')
		),
		now() - interval '1 minute'),
	'{"added": 1, "removed": 1}'::jsonb, 'reconcile adds and removes');
select pg_temp.eq((select source from simcluster.events where rkey = 'f9'), 'reconcile', 'missed follow becomes an event');
select pg_temp.eq((select kind from simcluster.events where rkey = 'old1'), 'unfollow', 'missed unfollow becomes an event');
-- A read that began before alice deleted f5 (a follow of eve) lists it;
-- the tombstone keeps it from coming back.
select simcluster.reconcile_graph('did:plc:alice',
	jsonb_build_array(
		jsonb_build_object('kind', 'follow', 'rkey', 'f2', 'subject', 'did:plc:cara', 'made', now() - interval '1 hour'),
		jsonb_build_object('kind', 'follow', 'rkey', 'f5', 'subject', 'did:plc:eve', 'made', now() - interval '5 days')
	), now() - interval '1 hour');
select pg_temp.eq((select subject from simcluster.graph_records where actor = 'did:plc:alice' and rkey = 'f5'), null::text,
	'tombstone holds');
select pg_temp.eq((select gone_at is not null from simcluster.graph_records where actor = 'did:plc:alice' and rkey = 'f5'), true,
	'and stays gone');
-- A follow seen live after the read began is not taken for gone.
select pg_temp.eq((select gone_at from simcluster.graph_records where actor = 'did:plc:cara' and rkey = 'f4'), null::timestamptz,
	'cara''s follow is still there');
select simcluster.reconcile_graph('did:plc:cara', '[]'::jsonb, (select t from t0) - interval '1 minute');
select pg_temp.eq((select gone_at from simcluster.graph_records where actor = 'did:plc:cara' and rkey = 'f4'), null::timestamptz,
	'seen after the read began, so kept');
-- dan's PDS can list his follows but not his blocks: his blocks are left
-- as they were, and his follows count as read.
insert into simcluster.graph_records (actor, kind, rkey, subject, made_at, seen_at)
values ('did:plc:dan', 'follow', 'k1', 'did:plc:alice', now() - interval '30 days', now() - interval '20 days'),
	('did:plc:dan', 'block', 'k2', 'did:plc:bob', now() - interval '30 days', now() - interval '20 days');
select pg_temp.eq(
	simcluster.reconcile_graph('did:plc:dan', '[]'::jsonb, now() - interval '1 minute', true, 'reconcile', array['follow']),
	'{"added": 0, "removed": 1}'::jsonb, 'a read of follows alone removes only follows');
select pg_temp.eq((select gone_at from simcluster.graph_records where actor = 'did:plc:dan' and rkey = 'k2'), null::timestamptz,
	'the block it could not read stays');
select pg_temp.eq((select graph_read_at is not null from simcluster.accounts where did = 'did:plc:dan'), true,
	'follows read counts as read');
select simcluster.graph_read();

-- ——— Orbit ———

select pg_temp.eq(simcluster.write_orbit((now() at time zone 'UTC')::date + 1,
	'[{"did":"did:plc:stranger","followers":12},{"did":"did:plc:alice","followers":3}]'::jsonb), 1,
	'orbit keeps outsiders only');
select pg_temp.eq((select interactions_in from simcluster.orbit where did = 'did:plc:stranger'), 1, 'orbit counts members'' interactions');
-- A second read the same day replaces the first.
select simcluster.write_orbit((now() at time zone 'UTC')::date + 1, '[{"did":"did:plc:other","followers":11}]'::jsonb, true);
select pg_temp.eq((select string_agg(did, ',') from simcluster.orbit), 'did:plc:other', 'a second read replaces the day');
select simcluster.write_orbit((now() at time zone 'UTC')::date + 1,
	'[{"did":"did:plc:stranger","followers":12}]'::jsonb, true);

-- ——— The clock ———

select simcluster.tick((extract(epoch from now()) * 1000000)::bigint);
select pg_temp.eq((select count(*) from simcluster.activity)::int > 0, true, 'activity sampled');
select pg_temp.eq(
	(select active from simcluster.activity where at = (select min(at) from simcluster.activity)),
	(select count(distinct actor)::int from simcluster.events e join simcluster.accounts a on a.did = e.actor and a.member
		where e.at > (select min(at) from simcluster.activity) - interval '30 minutes'
			and e.at <= (select min(at) from simcluster.activity)),
	'first sample counts the members active in its window');
select pg_temp.eq((select (groups -> 'community:A' ->> 1)::int from simcluster.activity limit 1), 1,
	'one member in community A now (bob left)');
-- Closeness is a call of its own.
select pg_temp.eq((select closeness_through from simcluster.status), null::date, 'tick leaves closeness alone');
select pg_temp.eq((simcluster.closeness_tick() ->> 'left')::int, 0, 'the first closeness is today''s');
select pg_temp.eq((select closeness_through from simcluster.status), (now() at time zone 'UTC')::date, 'closeness taken');
select pg_temp.eq((select mutuals from simcluster.closeness where did = 'did:plc:alice'), 1, 'alice and cara are mutuals');
select pg_temp.eq((select followers from simcluster.closeness where did = 'did:plc:cara'), 1,
	'cara: followed by alice (bob left, so his follow does not count)');

-- A whole day of events rolls up.
insert into simcluster.events (at, actor, collection, rkey, op, kind, subject, source)
values
	(now() - interval '2 days', 'did:plc:alice', 'app.bsky.feed.like', 'd1', 'create', 'like', 'did:plc:cara', 'backfill'),
	(now() - interval '2 days', 'did:plc:alice', 'app.bsky.feed.like', 'd2', 'create', 'like', 'did:plc:cara', 'backfill'),
	(now() - interval '2 days', 'did:plc:cara', 'app.bsky.feed.repost', 'd3', 'create', 'repost', 'did:plc:stranger', 'backfill');
update simcluster.status set rolled_through = null;
select simcluster.tick();
select simcluster.tick();
select pg_temp.eq(
	(select n from simcluster.daily_flows
		where day = ((now() - interval '2 days') at time zone 'UTC')::date and kind = 'like' and from_group = 'A1' and to_group = 'B'),
	2, 'daily flows by subgroup');
select pg_temp.eq(
	(select n from simcluster.daily_community_flows
		where day = ((now() - interval '2 days') at time zone 'UTC')::date and kind = 'like' and from_community = 'A'),
	2, 'summed to communities');
select pg_temp.eq(
	(select records from simcluster.daily_records
		where day = ((now() - interval '2 days') at time zone 'UTC')::date and grp = 'B' and collection = 'app.bsky.feed.repost'),
	1, 'daily records');

-- Prune: an event 8 days old goes, an old follow between members stays.
insert into simcluster.events (at, actor, collection, rkey, op, kind, subject, source)
values
	(now() - interval '8 days', 'did:plc:alice', 'app.bsky.feed.like', 'gone1', 'create', 'like', 'did:plc:cara', 'backfill'),
	(now() - interval '8 days', 'did:plc:alice', 'app.bsky.graph.follow', 'keep1', 'create', 'follow', 'did:plc:cara', 'backfill');
update simcluster.status set rolled_through = (now() at time zone 'UTC')::date - 1;
select simcluster.prune();
select pg_temp.eq((select count(*) from simcluster.events where rkey = 'gone1')::int, 0, 'old like pruned');
select pg_temp.eq((select count(*) from simcluster.events where rkey = 'keep1')::int, 1, 'old follow between members kept');

-- A backlog goes 50,000 events a call, and pruning isn't done until it has gone.
insert into simcluster.events (at, actor, collection, rkey, op, kind, subject, source)
select now() - interval '9 days', 'did:plc:alice', 'app.bsky.feed.like', 'many' || g, 'create', 'like', 'did:plc:cara', 'backfill'
from generate_series(1, 50001) g;
update simcluster.status set pruned_at = null;
select pg_temp.eq(simcluster.prune(), '{"events": 50000, "graph": 0, "more": true}'::jsonb, 'a full batch says there may be more');
select pg_temp.eq((select pruned_at from simcluster.status), null::timestamptz, 'not pruned yet');
select pg_temp.eq(simcluster.prune(), '{"events": 1, "graph": 0, "more": false}'::jsonb, 'then the rest');
select pg_temp.eq((select pruned_at is not null from simcluster.status), true, 'and now pruned');

-- ——— Closeness, days missed ———

create function pg_temp.day(back integer) returns date language sql as $$
	select (now() at time zone 'UTC')::date - back;
$$;
create function pg_temp.start_of(back integer) returns timestamptz language sql as $$
	select pg_temp.day(back)::timestamp at time zone 'UTC';
$$;

-- Last counted two days ago. Since then cara stopped following alice, at noon
-- yesterday, and dan was added an hour before that.
update simcluster.graph_records set seen_at = now() - interval '20 days';
update simcluster.accounts set added_at = now() - interval '20 days';
update simcluster.graph_records set gone_at = pg_temp.start_of(1) + interval '12 hours'
where actor = 'did:plc:cara' and rkey = 'f4';
update simcluster.accounts set added_at = pg_temp.start_of(1) + interval '11 hours' where did = 'did:plc:dan';
delete from simcluster.closeness;
select simcluster.snapshot_closeness(pg_temp.day(2));
update simcluster.status set closeness_through = pg_temp.day(2), rolled_through = pg_temp.day(1);

-- The week before yesterday is kept until yesterday has been counted. Two of
-- these are older than 7 days, and only the first is older than that week.
insert into simcluster.events (at, actor, collection, rkey, op, kind, subject, source)
values
	(pg_temp.start_of(8) - interval '1 second', 'did:plc:alice', 'app.bsky.feed.like', 'w1', 'create', 'like', 'did:plc:cara', 'backfill'),
	(pg_temp.start_of(8), 'did:plc:alice', 'app.bsky.feed.like', 'w2', 'create', 'like', 'did:plc:cara', 'backfill');
select simcluster.prune();
select pg_temp.eq((select string_agg(rkey, ',') from simcluster.events where rkey in ('w1', 'w2')), 'w2',
	'what a missed day needs is kept');

select pg_temp.eq(simcluster.closeness_tick() - 'accounts', jsonb_build_object('day', pg_temp.day(1), 'left', 1),
	'the day missed first');
select pg_temp.eq((select mutuals from simcluster.closeness where day = pg_temp.day(1) and did = 'did:plc:alice'), 1,
	'from the graph as it stood that morning');
select pg_temp.eq((select count(*) from simcluster.closeness where day = pg_temp.day(1) and did = 'did:plc:dan')::int, 0,
	'and nobody added since');
select pg_temp.eq(
	(select interactions_out from simcluster.closeness where day = pg_temp.day(1) and did = 'did:plc:alice'),
	(select count(*)::int from simcluster.interactions
		where actor = 'did:plc:alice' and subject_member and kind in ('reply', 'quote', 'mention', 'repost', 'like')
			and at >= pg_temp.start_of(8) and at < pg_temp.start_of(1)),
	'with the whole of its week');
select pg_temp.eq(
	(select interactions_in from simcluster.closeness where day = pg_temp.day(1) and did = 'did:plc:cara'),
	(select count(*)::int from simcluster.interactions
		where subject = 'did:plc:cara' and actor_member and kind in ('reply', 'quote', 'mention', 'repost', 'like')
			and at >= pg_temp.start_of(8) and at < pg_temp.start_of(1)),
	'both ways');
select pg_temp.eq(simcluster.closeness_tick() - 'accounts', jsonb_build_object('day', pg_temp.day(0), 'left', 0),
	'then today');
select pg_temp.eq((select mutuals from simcluster.closeness where day = pg_temp.day(0) and did = 'did:plc:alice'), 0,
	'after the unfollow');
select pg_temp.eq((select count(*) from simcluster.closeness where day = pg_temp.day(0) and did = 'did:plc:dan')::int, 1,
	'with dan');
select pg_temp.eq(simcluster.closeness_tick(), '{"left": 0}'::jsonb, 'then nothing until tomorrow');
update simcluster.status set rolled_through = pg_temp.day(1);
select simcluster.prune();
select pg_temp.eq((select count(*) from simcluster.events where rkey = 'w2')::int, 0, 'and its week can go');

-- Away for longer than events are kept for: it starts six days back.
update simcluster.status set closeness_through = pg_temp.day(30);
insert into simcluster.events (at, actor, collection, rkey, op, kind, subject, source)
values
	(now() - interval '14 days 1 minute', 'did:plc:alice', 'app.bsky.feed.like', 'w3', 'create', 'like', 'did:plc:cara', 'backfill'),
	(pg_temp.start_of(13), 'did:plc:alice', 'app.bsky.feed.like', 'w4', 'create', 'like', 'did:plc:cara', 'backfill');
select simcluster.prune();
select pg_temp.eq((select string_agg(rkey, ',') from simcluster.events where rkey in ('w3', 'w4')), 'w4',
	'events wait two weeks at most');
select pg_temp.eq(simcluster.closeness_tick() - 'accounts', jsonb_build_object('day', pg_temp.day(6), 'left', 6),
	'six days back at most');

-- An outage keeps samples out of the stretch it covers.
select simcluster.note_outage(now() + interval '1 hour', now() + interval '3 hours', 'test');
select pg_temp.eq((select count(*) from simcluster.outages)::int, 1, 'outage noted');

-- ——— Which collections are tracked ———

select simcluster.report('test', 4, 6, true, array['app.bsky.*']);
select simcluster.report('test', 4, 6, false, array['app.bsky.*']);
select simcluster.report('test', 4, 6, false, null);
select pg_temp.eq((select count(*) from simcluster.coverage)::int, 1, 'the same list is logged once');
select simcluster.report('test', 4, 6, false, array['app.bsky.*', 'fm.teal.*']);
select pg_temp.eq((select collections from simcluster.coverage order by since desc limit 1),
	array['app.bsky.*', 'fm.teal.*'], 'a changed list is logged');
select pg_temp.eq((select version from simcluster.status), 'test', 'report still writes the status');

-- ——— Whether the pulse is fresh ———

create function pg_temp.fresh() returns boolean language sql as $$
	select (simcluster.pulse(30, 0) ->> 'fresh')::boolean
$$;
-- In a transaction rolled back at the end, so the checks after see what was there before.
begin;
delete from simcluster.events where at > now() - interval '10 minutes';
update simcluster.status set heartbeat_at = now(), seen_us = (extract(epoch from now()) * 1000000)::bigint;
select pg_temp.eq(pg_temp.fresh(), false, 'a heartbeat with nothing from the stream is stale');
insert into simcluster.events (at, actor, collection, rkey, op, kind, source) values
	(now() - interval '1 minute', 'did:plc:alice', 'app.bsky.feed.post', 'fresh1', 'create', 'post', 'reconcile');
select pg_temp.eq(pg_temp.fresh(), false, 'a record the daily read found says nothing of the stream');
insert into simcluster.events (at, actor, collection, rkey, op, kind, source) values
	(now() - interval '6 minutes', 'did:plc:alice', 'app.bsky.feed.post', 'fresh2', 'create', 'post', 'live');
select pg_temp.eq(pg_temp.fresh(), false, 'a record from six minutes ago is too old');
insert into simcluster.events (at, actor, collection, rkey, op, kind, source) values
	(now() - interval '4 minutes', 'did:plc:alice', 'app.bsky.feed.post', 'fresh3', 'create', 'post', 'live');
select pg_temp.eq(pg_temp.fresh(), true, 'a heartbeat and a record from the stream are fresh');
update simcluster.status set seen_us = (extract(epoch from now() - interval '50 minutes') * 1000000)::bigint;
select pg_temp.eq(pg_temp.fresh(), true, 'a lane quiet for fifty minutes is still fresh');
update simcluster.status set seen_us = (extract(epoch from now() - interval '61 minutes') * 1000000)::bigint;
select pg_temp.eq(pg_temp.fresh(), false, 'a lane more than an hour behind is stale, though others bring records');
update simcluster.status set seen_us = null;
select pg_temp.eq(pg_temp.fresh(), false, 'a stream that has seen nothing yet is stale');
update simcluster.status set seen_us = (extract(epoch from now()) * 1000000)::bigint;
update simcluster.status set heartbeat_at = now() - interval '4 minutes';
select pg_temp.eq(pg_temp.fresh(), false, 'an old heartbeat is stale, whatever came before it');
update simcluster.status set heartbeat_at = null;
select pg_temp.eq(pg_temp.fresh(), false, 'no heartbeat yet is stale');
rollback;

-- ——— Who may do what ———

set role anon;
select pg_temp.eq((simcluster.pulse(30, 5) ->> 'members')::int, 3, 'anon can read the pulse');
select pg_temp.eq((select count(*) from simcluster.flows)::int > 0, true, 'anon can read flows');
select pg_temp.eq((select count(*) from simcluster.coverage)::int, 2, 'anon can read coverage');
do $$
begin
	perform simcluster.ingest('[]'::jsonb);
	raise exception 'FAIL anon could call ingest';
exception when insufficient_privilege then null;
end $$;
do $$
begin
	insert into simcluster.status (id) values (true);
	raise exception 'FAIL anon could write';
exception when insufficient_privilege then null;
end $$;
reset role;

set role service_role;
select pg_temp.eq(simcluster.ingest('[]'::jsonb) >= 0, true, 'service role can ingest');
reset role;

\o
\echo 'simcluster schema: all checks passed'
