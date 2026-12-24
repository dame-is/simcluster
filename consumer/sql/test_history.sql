-- Checks 012_history.sql against a local Postgres. Not for Supabase. It loads
-- 012 itself, on a fresh database with 001 loaded, since part of what it checks
-- is what the file makes of an activity that was there before it. test.sql
-- should pass with 012 loaded as well.
--
--   createdb sc_history
--   psql -d sc_history -f consumer/sql/roles.sql
--   psql -v ON_ERROR_STOP=1 -d sc_history -f consumer/sql/001_simcluster.sql \
--     -f consumer/sql/test_history.sql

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
create function pg_temp.day(back integer) returns date language sql as $$
	select (now() at time zone 'UTC')::date - back;
$$;
create function pg_temp.noon(back integer) returns timestamptz language sql as $$
	select (pg_temp.day(back)::timestamp + interval '12 hours') at time zone 'UTC';
$$;

-- Alice and bob are members, dan is in the graph without a label, and eve is
-- a member the graph doesn't have, who was added yesterday.
select simcluster.seed_accounts('[
	{"did":"did:plc:alice","handle":"alice.test","graph_label":"simcluster","community":"A","subgroup":"A1","graph_index":0},
	{"did":"did:plc:bob","handle":"bob.test","graph_label":"simcluster","community":"B","subgroup":"B2","graph_index":1},
	{"did":"did:plc:dan","handle":"dan.test","graph_label":"simcluster-friends","community":"B","subgroup":"B1","graph_index":2}
]'::jsonb);
select simcluster.set_labels('[
	{"uri":"did:plc:alice","val":"simcluster","cts":"2026-12-18T16:00:00Z"},
	{"uri":"did:plc:bob","val":"simcluster","cts":"2026-12-18T16:01:00Z"},
	{"uri":"did:plc:eve","val":"simcluster-friends","cts":"2026-12-20T10:00:00Z"}
]'::jsonb, '100', true);
update simcluster.accounts set added_at = pg_temp.noon(20) where did <> 'did:plc:eve';
update simcluster.accounts set added_at = pg_temp.noon(1) where did = 'did:plc:eve';

insert into simcluster.events (at, actor, collection, rkey, op, kind, subject, quoted, mentions) values
	(pg_temp.noon(2), 'did:plc:alice', 'app.bsky.feed.post', 'p1', 'create', 'post', null, null, null),
	(pg_temp.noon(2), 'did:plc:alice', 'app.bsky.feed.post', 'p2', 'create', 'reply', 'did:plc:bob', null, null),
	(pg_temp.noon(2), 'did:plc:alice', 'app.bsky.feed.post', 'p3', 'create', 'quote', 'did:plc:stranger', null, array['did:plc:bob']),
	(pg_temp.noon(2), 'did:plc:alice', 'app.bsky.feed.like', 'l1', 'create', 'like', 'did:plc:dan', null, null),
	(pg_temp.noon(2), 'did:plc:alice', 'app.bsky.feed.like', 'l2', 'create', 'like', 'did:plc:alice', null, null),
	(pg_temp.noon(2), 'did:plc:alice', 'app.bsky.graph.follow', 'f1', 'create', 'follow', 'did:plc:bob', null, null),
	(pg_temp.noon(2), 'did:plc:alice', 'app.bsky.graph.block', 'b1', 'create', 'block', 'did:plc:bob', null, null),
	(pg_temp.noon(2), 'did:plc:alice', 'app.bsky.feed.like', 'l0', 'delete', 'unlike', 'did:plc:bob', null, null),
	(pg_temp.noon(2), 'did:plc:dan', 'app.bsky.feed.repost', 'r1', 'create', 'repost', 'did:plc:alice', null, null),
	(pg_temp.noon(1), 'did:plc:bob', 'app.bsky.feed.post', 'p1', 'create', 'post', null, null, null),
	-- Already partly pruned, so not counted.
	(pg_temp.noon(7), 'did:plc:alice', 'app.bsky.graph.follow', 'f0', 'create', 'follow', 'did:plc:bob', null, null);
update simcluster.status set rolled_through = pg_temp.day(2);

\ir 012_history.sql

create function pg_temp.did(name text, back integer) returns simcluster.daily_accounts language sql as $$
	select d from simcluster.daily_accounts d where d.did = 'did:plc:' || name and d.day = pg_temp.day(back);
$$;

-- ── What was there before ──

select pg_temp.eq((select count(*) from simcluster.group_history)::int, 3, 'everyone with a place has one row');
select pg_temp.eq(
	(select (community, subgroup, since, until)::text from simcluster.group_history where did = 'did:plc:alice'),
	('A'::text, 'A1'::text, pg_temp.noon(20), null::timestamptz)::text, 'from when they were added');
select pg_temp.eq((select min(day) from simcluster.daily_accounts), pg_temp.day(6), 'the first whole day events has');
select pg_temp.eq((select max(day) from simcluster.daily_accounts), pg_temp.day(2), 'nothing after the last day rolled up');

-- ── A day ──

select pg_temp.eq(
	pg_temp.did('alice', 2)::text,
	(pg_temp.day(2), 'did:plc:alice', true, 8, 1, 1, 1, 0, 2, 1, 2, 0)::text,
	'alice: 8 records, a post, a reply, a quote, 2 likes, a follow, and bob replied to and mentioned');
select pg_temp.eq((pg_temp.did('bob', 2)).got, 2, 'bob got the reply and the mention');
select pg_temp.eq((pg_temp.did('bob', 2)).records, 0, 'and has a row for a day he did nothing');
select pg_temp.eq((pg_temp.did('dan', 2)).member, false, 'dan is no member');
select pg_temp.eq((pg_temp.did('dan', 2)).given, 1, 'who gave a member a repost');
select pg_temp.eq((pg_temp.did('dan', 2)).got, 1, 'and got a like from one');
select pg_temp.eq((pg_temp.did('eve', 2)).did, null::text, 'eve was not tracked yet');

-- The consumer's own way in counts the accounts too, and again changes nothing.
select simcluster.rollup_day(pg_temp.day(1));
select simcluster.rollup_day(pg_temp.day(1));
select pg_temp.eq((pg_temp.did('bob', 1)).posts, 1, 'the roll-up counts accounts');
select pg_temp.eq((pg_temp.did('eve', 1)).records, 0, 'eve is tracked now');
select pg_temp.eq((select count(*) from simcluster.daily_accounts where day = pg_temp.day(1))::int, 4, 'a row each');
select pg_temp.eq((select sum(records) from simcluster.daily_records where day = pg_temp.day(1))::int, 1, 'and still counts groups');

-- ── A rebuilt graph ──

create temp table t1 as select now() as at;
-- The same graph again moves nobody.
select simcluster.seed_accounts('[
	{"did":"did:plc:alice","handle":"alice.test","graph_label":"simcluster","community":"A","subgroup":"A1","graph_index":0},
	{"did":"did:plc:bob","handle":"bob.test","graph_label":"simcluster","community":"B","subgroup":"B2","graph_index":1},
	{"did":"did:plc:dan","handle":"dan.test","graph_label":"simcluster-friends","community":"B","subgroup":"B1","graph_index":2}
]'::jsonb);
select pg_temp.eq((select count(*) from simcluster.group_history)::int, 3, 'the same graph writes nothing');

-- Alice's subgroup changes, bob stays, dan is gone, and eve has a place.
select simcluster.seed_accounts('[
	{"did":"did:plc:alice","handle":"alice.test","graph_label":"simcluster","community":"A","subgroup":"A2","graph_index":0},
	{"did":"did:plc:bob","handle":"bob.test","graph_label":"simcluster","community":"B","subgroup":"B2","graph_index":1},
	{"did":"did:plc:eve","handle":"eve.test","graph_label":"simcluster-friends","community":"C","subgroup":"C1","graph_index":2}
]'::jsonb);
select pg_temp.eq(
	(select array_agg(subgroup || case when until is null then '' else ' ended' end order by since)
		from simcluster.group_history where did = 'did:plc:alice'),
	array['A1 ended', 'A2'], 'alice moved');
select pg_temp.eq(
	(select a.until = b.since from simcluster.group_history a join simcluster.group_history b using (did)
		where did = 'did:plc:alice' and a.subgroup = 'A1' and b.subgroup = 'A2'),
	true, 'with no gap');
select pg_temp.eq((select count(*) from simcluster.group_history where did = 'did:plc:bob')::int, 1, 'bob did not');
select pg_temp.eq((select until is not null from simcluster.group_history where did = 'did:plc:dan'), true, 'dan''s ended');
select pg_temp.eq((select subgroup from simcluster.group_history where did = 'did:plc:eve'), 'C1', 'eve has one');
select pg_temp.eq(
	(select subgroup from simcluster.group_history
		where did = 'did:plc:alice' and since <= pg_temp.noon(2) and coalesce(until > pg_temp.noon(2), true)),
	'A1', 'where alice was on a day');

-- Twice in one transaction keeps where it ended up.
begin;
update simcluster.accounts set subgroup = 'A3' where did = 'did:plc:alice';
update simcluster.accounts set subgroup = 'A4' where did = 'did:plc:alice';
commit;
select pg_temp.eq(
	(select array_agg(subgroup order by since) from simcluster.group_history where did = 'did:plc:alice'),
	array['A1', 'A2', 'A4'], 'only the last of two moves at once');

-- ── Who may do what ──

set role anon;
select pg_temp.eq((select count(*) > 0 from simcluster.daily_accounts), true, 'anon can read the days');
select pg_temp.eq((select count(*) > 0 from simcluster.group_history), true, 'anon can read the groups');
do $$
begin
	perform simcluster.rollup_accounts(current_date);
	raise exception 'FAIL anon could roll up a day';
exception when insufficient_privilege then null;
end $$;
do $$
begin
	delete from simcluster.group_history where did = 'did:plc:alice';
	raise exception 'FAIL anon could write';
exception when insufficient_privilege then null;
end $$;
reset role;
set role service_role;
select simcluster.rollup_day(pg_temp.day(1));
update simcluster.accounts set subgroup = 'A5' where did = 'did:plc:alice';
reset role;
select pg_temp.eq(
	(select subgroup from simcluster.group_history where did = 'did:plc:alice' and until is null),
	'A5', 'the consumer''s own role writes the history');

\o
\echo 'history: all checks passed'
