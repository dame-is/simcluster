-- Checks 013_site_usage.sql against a local Postgres, on a fresh database with
-- 001 loaded. Not for Supabase.
--
--   createdb sc_usage
--   psql -d sc_usage -f consumer/sql/roles.sql
--   psql -v ON_ERROR_STOP=1 -d sc_usage -f consumer/sql/001_simcluster.sql \
--     -f consumer/sql/013_site_usage.sql -f consumer/sql/test_site_usage.sql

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
create function pg_temp.visits(p_place text, p_who text) returns text language sql as $$
	select concat_ws(' ', opens, day_firsts, month_firsts) from simcluster.site_visits
	where place = p_place and who = p_who and day = (now() at time zone 'UTC')::date;
$$;
create function pg_temp.refused(p_items jsonb) returns boolean language plpgsql as $$
begin
	perform simcluster.site_opened(p_items);
	return false;
exception when invalid_parameter_value then return true;
end;
$$;

-- ── What browsers say ──

set role anon;
select simcluster.site_opened('[
	{"place": "site", "who": "member", "day": true, "month": true},
	{"place": "chat", "who": "member", "day": true, "month": true}
]');
select simcluster.site_opened('[{"place": "chat", "who": "member", "day": false, "month": false}]');
select simcluster.site_opened('[{"place": "chat", "who": "member", "day": true, "month": false}]');
select simcluster.site_opened('[{"place": "map", "who": "visitor", "day": true, "month": true}]');
-- Neither of these is a place or a sort of person, and nothing more is kept than is asked for.
select simcluster.site_opened('[{"place": "cellar", "who": "member"}, {"place": "chat", "who": "did:plc:alice"}]');
select simcluster.site_opened('[{"place": "polls", "who": "member", "day": "yes", "month": 7, "did": "did:plc:alice"}]');
-- The same place twice in one is once.
select simcluster.site_opened('[{"place": "feed", "who": "visitor"}, {"place": "feed", "who": "visitor"}]');
do $$
begin
	perform 1 from simcluster.site_visits;
	raise exception 'FAIL anon could read the visits';
exception when insufficient_privilege then null;
end $$;
do $$
begin
	perform 1 from simcluster.site_writes;
	raise exception 'FAIL anon could read what was written';
exception when insufficient_privilege then null;
end $$;
do $$
begin
	perform simcluster.site_wrote('[{"room": "chat", "what": "chat"}]');
	raise exception 'FAIL anon could say what was written';
exception when insufficient_privilege then null;
end $$;
reset role;

select pg_temp.eq(pg_temp.visits('site', 'member'), '1 1 1', 'the site');
select pg_temp.eq(pg_temp.visits('chat', 'member'), '3 2 1', 'the chat, opened three times');
select pg_temp.eq(pg_temp.visits('map', 'visitor'), '1 1 1', 'the map');
select pg_temp.eq(pg_temp.visits('polls', 'member'), '1 0 0', 'only true is a first');
select pg_temp.eq(pg_temp.visits('feed', 'visitor'), '1 0 0', 'the same place twice');
select pg_temp.eq((select count(*) from simcluster.site_visits)::int, 5, 'and nothing else');

select pg_temp.eq(pg_temp.refused('[]'), true, 'nothing');
select pg_temp.eq(pg_temp.refused('{"place": "chat"}'), true, 'not a list');
select pg_temp.eq(pg_temp.refused(null), true, 'null');
select pg_temp.eq(pg_temp.refused('[{}, {}, {}]'), true, 'too many');

-- ── What the consumer says ──

set role service_role;
select simcluster.site_wrote('[
	{"room": "chat", "what": "chat"}, {"room": "chat", "what": "map"}, {"room": "chat", "what": "chat"},
	{"room": "polls"}, {"what": "note"}
]');
select simcluster.site_wrote('[{"room": "chat", "what": "chat"}]');
select simcluster.site_wrote('[]');
select pg_temp.eq(
	(select array_agg(room || ':' || what || ' ' || n order by room, what) from simcluster.site_writes),
	array['chat:chat 3', 'chat:map 1', 'polls:? 1'], 'what was written');
reset role;

\o
\echo 'usage: all checks passed'
