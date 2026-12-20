-- Checks 003_crossings.sql against a local Postgres, on a fresh database
-- with 001 loaded. Not for Supabase.
--
--   createdb sc_crossings
--   psql -d sc_crossings -f consumer/sql/roles.sql
--   psql -v ON_ERROR_STOP=1 -d sc_crossings -f consumer/sql/001_simcluster.sql \
--     -f consumer/sql/003_crossings.sql -f consumer/sql/test_crossings.sql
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

-- An event as the consumer sends it.
create or replace function pg_temp.ev(
	p_at timestamptz, p_actor text, p_kind text, p_subject text, p_rkey text,
	p_op text default 'create', p_collection text default null
)
returns jsonb language sql as $$
	select jsonb_build_object(
		'at', p_at, 'made', p_at, 'actor', 'did:plc:' || p_actor,
		'collection', coalesce(p_collection, case p_kind
			when 'follow' then 'app.bsky.graph.follow'
			when 'reply' then 'app.bsky.feed.post'
			else 'app.bsky.feed.post' end),
		'rkey', p_rkey, 'op', p_op, 'kind', p_kind,
		'subject', case when p_subject is null then null else 'did:plc:' || p_subject end
	);
$$;

-- Teams: a1 and a2 on A, b1, b2 and o1 on B, c1 on C. x is a member who
-- joined after the Map was saved (no community): a free agent. y is on the
-- Map but has lost the label.
select simcluster.seed_accounts('[
	{"did":"did:plc:a1","handle":"a1.test","graph_label":"simcluster","community":"A","subgroup":"A1","graph_index":0},
	{"did":"did:plc:a2","handle":"a2.test","graph_label":"simcluster","community":"A","subgroup":"A2","graph_index":1},
	{"did":"did:plc:b1","handle":"b1.test","graph_label":"simcluster","community":"B","subgroup":"B1","graph_index":2},
	{"did":"did:plc:b2","handle":"b2.test","graph_label":"simcluster","community":"B","subgroup":"B2","graph_index":3},
	{"did":"did:plc:o1","handle":"o1.test","graph_label":"simcluster","community":"B","subgroup":"B1","graph_index":4},
	{"did":"did:plc:c1","handle":"c1.test","graph_label":"simcluster","community":"C","subgroup":"C1","graph_index":5},
	{"did":"did:plc:y","handle":"y.test","graph_label":"simcluster","community":"C","subgroup":"C1","graph_index":6}
]'::jsonb);
select simcluster.set_labels('[
	{"uri":"did:plc:a1","val":"simcluster","cts":"2026-12-18T16:00:00Z"},
	{"uri":"did:plc:a2","val":"simcluster","cts":"2026-12-18T16:00:00Z"},
	{"uri":"did:plc:b1","val":"simcluster","cts":"2026-12-18T16:00:00Z"},
	{"uri":"did:plc:b2","val":"simcluster","cts":"2026-12-18T16:00:00Z"},
	{"uri":"did:plc:o1","val":"simcluster","cts":"2026-12-18T16:00:00Z"},
	{"uri":"did:plc:c1","val":"simcluster-friends","cts":"2026-12-18T16:00:00Z"},
	{"uri":"did:plc:x","val":"simcluster","cts":"2026-12-19T16:00:00Z"}
]'::jsonb, '1', true);

-- The season: four weeks, from 13 days ago. Week 1 is days -13 to -6,
-- week 2 from -6.
create temp table t0 as select date_trunc('hour', now()) as t;
create or replace function pg_temp.day(n numeric) returns timestamptz language sql as $$
	select (select t from t0) + make_interval(secs => n * 86400);
$$;

-- Before the season: a1 and b1 follow each other (a tie), c1 follows b1.
select simcluster.ingest(jsonb_build_array(
	pg_temp.ev(pg_temp.day(-20), 'a1', 'follow', 'b1', 'f-a1-b1'),
	pg_temp.ev(pg_temp.day(-20), 'b1', 'follow', 'a1', 'f-b1-a1'),
	pg_temp.ev(pg_temp.day(-30), 'c1', 'follow', 'b1', 'f-c1-b1')
), null, null, null, 'backfill');

select pg_temp.eq(
	(simcluster.start_season('s1', 'Season 1', pg_temp.day(-13), pg_temp.day(15), true, '{"AB": 10, "BC": 6}'::jsonb)
		-> 'teams')::text,
	'{"A": 2, "B": 3, "C": 1}', 'teams frozen from the Map (no free agent, nobody unlabelled)');
select pg_temp.eq((select count(*) from simcluster.season_roster where did = 'did:plc:x')::int, 0, 'free agent not on a team');

select simcluster.ingest(jsonb_build_array(
	-- Before the season: an exchange that doesn't count.
	pg_temp.ev(pg_temp.day(-14), 'a2', 'reply', 'b2', 'r1'),
	pg_temp.ev(pg_temp.day(-14) + interval '1 hour', 'b2', 'reply', 'a2', 'r2'),
	-- Week 1: a1 and b1 talk (tied: one plank).
	pg_temp.ev(pg_temp.day(-10), 'a1', 'reply', 'b1', 'r3'),
	pg_temp.ev(pg_temp.day(-10) + interval '1 hour', 'b1', 'reply', 'a1', 'r4'),
	-- Week 1: a2 replies to c1, who never answers.
	pg_temp.ev(pg_temp.day(-10), 'a2', 'reply', 'c1', 'r5'),
	-- Week 1: a1 and a2 talk, on the same team.
	pg_temp.ev(pg_temp.day(-9), 'a1', 'reply', 'a2', 'r6'),
	pg_temp.ev(pg_temp.day(-9), 'a2', 'reply', 'a1', 'r7'),
	-- b2 replies in week 1 and c1 answers 5.5 days later, in week 2.
	pg_temp.ev(pg_temp.day(-9), 'b2', 'reply', 'c1', 'r8'),
	pg_temp.ev(pg_temp.day(-3.5), 'c1', 'reply', 'b2', 'r9'),
	-- a2 replies to b2, and b2 answers 9 days later: too late.
	pg_temp.ev(pg_temp.day(-12), 'a2', 'reply', 'b2', 'r10'),
	pg_temp.ev(pg_temp.day(-3), 'b2', 'reply', 'a2', 'r11'),
	-- The free agent and a1 talk: no team, no crossing.
	pg_temp.ev(pg_temp.day(-8), 'x', 'reply', 'a1', 'r12'),
	pg_temp.ev(pg_temp.day(-8), 'a1', 'reply', 'x', 'r13'),
	-- Week 1: b1 follows c1 back: a new mutual.
	pg_temp.ev(pg_temp.day(-11), 'b1', 'follow', 'c1', 'f-b1-c1'),
	-- Week 2: a1 and b1 again.
	pg_temp.ev(pg_temp.day(-2), 'a1', 'reply', 'b1', 'r14'),
	pg_temp.ev(pg_temp.day(-2) + interval '1 hour', 'b1', 'reply', 'a1', 'r15'),
	-- Week 2: o1 and a2 talk (o1 will opt out).
	pg_temp.ev(pg_temp.day(-2), 'o1', 'reply', 'a2', 'r16'),
	pg_temp.ev(pg_temp.day(-2) + interval '1 hour', 'a2', 'reply', 'o1', 'r17'),
	-- Week 2: c1 and a2 talk.
	pg_temp.ev(pg_temp.day(-1), 'c1', 'reply', 'a2', 'r18'),
	pg_temp.ev(pg_temp.day(-1) + interval '2 hours', 'a2', 'reply', 'c1', 'r19')
));

select simcluster.crossings_tick();

select pg_temp.eq((select ties_at is not null from simcluster.seasons where id = 's1'), true, 'ties noted');
select pg_temp.eq(
	(select string_agg(a || '-' || b, ',') from simcluster.season_ties where season = 's1'),
	'did:plc:a1-did:plc:b1', 'only a1 and b1 were mutuals at the start');

select pg_temp.eq(
	(select string_agg(format('%s:%s-%s:%s:%s:%s', week, replace(a, 'did:plc:', ''), replace(b, 'did:plc:', ''), border, how, fresh),
		' ' order by week, a, b) from simcluster.crossings),
	'1:a1-b1:AB:exchange:f 1:b1-c1:BC:mutual:t 2:a1-b1:AB:exchange:f 2:a2-c1:AC:exchange:t 2:a2-o1:AB:exchange:t 2:b2-c1:BC:exchange:t',
	'crossings found');
select pg_temp.eq(
	(select at from simcluster.crossings where a = 'did:plc:b2' and b = 'did:plc:c1'),
	pg_temp.day(-3.5), 'an exchange is complete at its second reply');

-- The same events again change nothing.
select simcluster.crossings_tick();
select pg_temp.eq((select count(*) from simcluster.crossings)::int, 6, 'a second tick adds nothing');

-- o1 opts out with a record in their own repo: their crossing goes.
select simcluster.ingest(jsonb_build_array(
	pg_temp.ev(pg_temp.day(0), 'o1', 'other', null, 'self', 'create', 'net.simcluster.optout')
));
select pg_temp.eq((simcluster.crossings_tick() ->> 'opted_out')::int, 1, 'opt-out record read');
select pg_temp.eq((select source from simcluster.optouts where did = 'did:plc:o1'), 'record', 'opted out by record');
select pg_temp.eq((select count(*) from simcluster.crossings where b = 'did:plc:o1')::int, 0, 'their crossings deleted');

-- New activity with o1 isn't counted while they are out.
select simcluster.ingest(jsonb_build_array(
	pg_temp.ev(pg_temp.day(0), 'o1', 'reply', 'c1', 'r20'),
	pg_temp.ev(pg_temp.day(0) + interval '1 minute', 'c1', 'reply', 'o1', 'r21')
));
select simcluster.crossings_tick();
select pg_temp.eq((select count(*) from simcluster.crossings where b = 'did:plc:o1' or a = 'did:plc:o1')::int, 0,
	'nothing counted while out');

-- The board, as anyone sees it.
set role anon;
create temp table board as select simcluster.crossings_board() as j;
select pg_temp.eq((select j -> 'season' ->> 'id' from board), 's1', 'the season on now');
select pg_temp.eq((select j -> 'season' ->> 'state' from board), 'on', 'state');
select pg_temp.eq((select (j -> 'season' ->> 'week')::int from board), 2, 'this week');
select pg_temp.eq((select (j -> 'season' ->> 'weeks')::int from board), 4, 'weeks');
select pg_temp.eq((select (j -> 'season' -> 'teams')::text from board), '{"A": 2, "B": 2, "C": 1}',
	'teams without the opted-out');
select pg_temp.eq(
	(select string_agg(format('%s=%s/%s/%s', b ->> 'border', b ->> 'planks', b ->> 'pairs', b ->> 'target'), ' ')
		from board, jsonb_array_elements(j -> 'season' -> 'bridges') b),
	'AB=1/1/10 AC=2/1/ BC=4/2/6', 'bridges: a pair counts once, two planks when fresh');
select pg_temp.eq(
	(select (j -> 'season' -> 'bridges' -> 2 -> 'weeks')::text from board), '[2, 2, 0, 0]', 'planks by week');
select pg_temp.eq(
	(select (j -> 'season' -> 'turnout')::text from board),
	'[{"week": 1, "crossed": {"A": 1, "B": 1, "C": 1}}, {"week": 2, "crossed": {"A": 2, "B": 2, "C": 1}}]',
	'turnout by week');
select pg_temp.eq(position('did:' in (select j::text from board)), 0, 'the board names nobody');

-- What anyone may read and call.
select pg_temp.eq((select count(*) from simcluster.seasons)::int, 1, 'anon can read seasons');
do $$
begin
	perform 1 from simcluster.crossings;
	raise exception 'FAIL anon could read crossings';
exception when insufficient_privilege then null;
end $$;
do $$
begin
	perform 1 from simcluster.optouts;
	raise exception 'FAIL anon could read opt-outs';
exception when insufficient_privilege then null;
end $$;
do $$
begin
	perform 1 from simcluster.season_roster;
	raise exception 'FAIL anon could read the roster';
exception when insufficient_privilege then null;
end $$;
do $$
begin
	perform simcluster.crossings_tick();
	raise exception 'FAIL anon could call crossings_tick';
exception when insufficient_privilege then null;
end $$;
do $$
begin
	perform simcluster.start_season('s9', 'x', now(), now() + interval '1 day');
	raise exception 'FAIL anon could start a season';
exception when insufficient_privilege then null;
end $$;
reset role;

-- A season that isn't shown counts, but the site doesn't see it.
select simcluster.update_season('s1', p_shown => false);
set role anon;
select pg_temp.eq((simcluster.crossings_board() -> 'season')::text, 'null', 'a hidden season is not on the board');
select pg_temp.eq(jsonb_array_length(simcluster.crossings_board() -> 'seasons'), 0, 'nor in the list');
reset role;
select simcluster.update_season('s1', p_shown => true);

-- o1 deletes the record and is back in; an admin opt-out stays until undone.
select simcluster.ingest(jsonb_build_array(
	pg_temp.ev(pg_temp.day(0) + interval '5 minutes', 'o1', 'other', null, 'self', 'delete', 'net.simcluster.optout')
));
select pg_temp.eq((simcluster.crossings_tick() ->> 'opted_in')::int, 1, 'record deleted, back in');
select pg_temp.eq((select count(*) from simcluster.optouts where back_at is null)::int, 0, 'nobody out');
select pg_temp.eq((select count(*) from simcluster.crossings where b = 'did:plc:o1' or a = 'did:plc:o1')::int, 0,
	'back in: neither the old crossing nor what they did while out comes back');
-- What they do once back counts.
select simcluster.ingest(jsonb_build_array(
	pg_temp.ev(pg_temp.day(0) + interval '10 minutes', 'o1', 'reply', 'a1', 'r22'),
	pg_temp.ev(pg_temp.day(0) + interval '11 minutes', 'a1', 'reply', 'o1', 'r23')
));
select simcluster.crossings_tick();
select pg_temp.eq(
	(select string_agg(border || ':' || how, ',') from simcluster.crossings where b = 'did:plc:o1' or a = 'did:plc:o1'),
	'AB:exchange', 'back in: new exchanges count');
-- Out and back again within one tick: what came before still doesn't count.
select simcluster.ingest(jsonb_build_array(
	pg_temp.ev(pg_temp.day(0) + interval '20 minutes', 'o1', 'other', null, 'self2', 'create', 'net.simcluster.optout'),
	pg_temp.ev(pg_temp.day(0) + interval '21 minutes', 'o1', 'other', null, 'self2', 'delete', 'net.simcluster.optout')
));
select simcluster.crossings_tick();
select pg_temp.eq((select count(*) from simcluster.crossings where b = 'did:plc:o1' or a = 'did:plc:o1')::int, 0,
	'out and back in one tick still clears what came before');
select pg_temp.eq(simcluster.set_optout('did:plc:c1', true), true, 'admin opt-out');
select pg_temp.eq((select count(*) from simcluster.crossings where a = 'did:plc:c1' or b = 'did:plc:c1')::int, 0,
	'admin opt-out deletes crossings at once');
select pg_temp.eq(simcluster.set_optout('did:plc:c1', false), false, 'admin opt-out undone');

-- The daily read finds an opt-out record the stream missed, then finds it gone.
select pg_temp.eq(simcluster.reconcile_optout('did:plc:b2', true, now() - interval '1 day', now()), true,
	'daily read: a record the stream missed takes the account out');
select pg_temp.eq((select count(*) from simcluster.crossings where a = 'did:plc:b2' or b = 'did:plc:b2')::int, 0,
	'daily read: their crossings go');
select pg_temp.eq(simcluster.reconcile_optout('did:plc:b2', false, null, now() + interval '1 second'), false,
	'daily read: the record gone, back in');
-- A listing that began before the stream saw an opt-out doesn't undo it.
select simcluster.ingest(jsonb_build_array(
	pg_temp.ev(now(), 'a2', 'other', null, 'self', 'create', 'net.simcluster.optout')
));
select simcluster.crossings_tick();
select pg_temp.eq(simcluster.reconcile_optout('did:plc:a2', false, null, now() - interval '1 hour'), true,
	'daily read: the stream wins a race');

-- The service role runs the clock.
set role service_role;
select pg_temp.eq((simcluster.crossings_tick() ? 'seasons'), true, 'service role can tick');
reset role;

\o
\echo 'crossings: all checks passed'
