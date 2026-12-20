-- Crossings: a game played across the borders between the Map's three
-- communities (A, B and C). Two accounts on different teams who reply to
-- each other within a week, or who start following each other, have made a
-- crossing. The cluster builds three bridges together out of them, one per
-- border, and each week the team with the most of its people crossing wins
-- the week. docs/crossings.md says how it plays and what it keeps.
--
-- Run once, after 001_simcluster.sql (and 002 where that applies), in the
-- SQL editor or with the Supabase MCP's apply_migration. It only adds: new
-- tables and functions, nothing in 001 changes. To start again, drop the
-- tables and functions it makes (the list is at the foot of docs/crossings.md).
--
-- Who can see what. The game's own tables (rosters, crossings, opt-outs)
-- are not readable with the public key: the site gets team totals from
-- crossings_board(), which names nobody. Seasons are public. The events
-- table that crossings are worked out from is public in 001, so this keeps
-- the game's own tables from adding to what can be read, nothing more.

begin;

-- ——— Seasons and teams ———

create table simcluster.seasons (
	id text primary key check (id ~ '^[a-z0-9][a-z0-9-]{0,40}$'),
	name text not null,
	starts_at timestamptz not null,
	ends_at timestamptz not null,
	shown boolean not null default false,
	targets jsonb not null default '{}'::jsonb,
	ties_at timestamptz,
	through_id bigint not null default 0,
	processed_at timestamptz,
	created_at timestamptz not null default now(),
	check (ends_at > starts_at),
	check (jsonb_typeof(targets) = 'object')
);
comment on table simcluster.seasons is
	'Seasons of Crossings, made with start_season(). Only seasons marked shown appear on the site; a season that is not shown still counts, for a preseason. Public read.';
comment on column simcluster.seasons.targets is 'Planks each bridge is aiming for, as {"AB": 200, "AC": 120, "BC": 180}. A bridge with no target has none.';
comment on column simcluster.seasons.ties_at is 'When the pairs who were already mutuals at the start were noted (season_ties). Done at the first tick after the season starts.';
comment on column simcluster.seasons.through_id is 'The events id up to which crossings_tick has looked for this season.';

create table simcluster.season_roster (
	season text not null references simcluster.seasons (id) on delete cascade,
	did text not null,
	team text not null check (team in ('A', 'B', 'C')),
	primary key (season, did)
);
comment on table simcluster.season_roster is
	'Who is on which team for a season: every member with a community on the Map when the season was made, frozen for the season. Members who joined after the Map was saved have no community and play as free agents (not here). Not public: the site works teams out from the saved graph.';

create index season_roster_did on simcluster.season_roster (did);

create table simcluster.season_ties (
	season text not null references simcluster.seasons (id) on delete cascade,
	a text not null,
	b text not null,
	primary key (season, a, b),
	check (a < b)
);
comment on table simcluster.season_ties is
	'Pairs on different teams who already followed each other when the season started. A crossing between them is worth one plank; between anyone else, two. Not public.';

-- ——— Crossings ———

create table simcluster.crossings (
	season text not null references simcluster.seasons (id) on delete cascade,
	week integer not null check (week >= 1),
	a text not null,
	b text not null,
	border text not null check (border in ('AB', 'AC', 'BC')),
	how text not null check (how in ('exchange', 'mutual')),
	at timestamptz not null,
	fresh boolean not null,
	primary key (season, week, a, b),
	check (a < b)
);
comment on table simcluster.crossings is
	'One row for each pair of accounts on different teams who crossed in a week of a season: replied to each other within 7 days (exchange) or started following each other (mutual). a is the lower DID. at is when the crossing was complete. fresh is true when they were not mutuals at the start of the season. Bridges count each pair once a season; turnout counts the people in a week''s rows. Not public: crossings_board() gives the totals.';

create index crossings_a on simcluster.crossings (a);
create index crossings_b on simcluster.crossings (b);

create table simcluster.optouts (
	did text primary key,
	at timestamptz not null default now(),
	back_at timestamptz,
	source text not null check (source in ('record', 'admin'))
);
comment on table simcluster.optouts is
	'Accounts that have left Crossings: by a net.simcluster.optout record in their own repo (source record), or by hand (source admin, set_optout). While back_at is null they are out: their crossings are deleted and they count in no team. Once back, only what they do after back_at counts. Not public.';
comment on column simcluster.optouts.at is 'When they last went out.';
comment on column simcluster.optouts.back_at is 'When they last came back, or null while they are out.';

-- Whether what an account did at a moment is left out of the game: it is
-- out now, or the moment was before it last came back.
create function simcluster.left_out(p_did text, p_at timestamptz)
returns boolean
language sql
stable
set search_path = ''
as $$
	select exists (
		select 1 from simcluster.optouts o
		where o.did = p_did and (o.back_at is null or p_at < o.back_at)
	);
$$;

create table simcluster.crossings_state (
	id boolean primary key default true check (id),
	optouts_through bigint not null default 0,
	ticked_at timestamptz
);
comment on table simcluster.crossings_state is
	'Where crossings_tick has got to in events for opt-out records. Not public.';

insert into simcluster.crossings_state (id) values (true);

-- ——— Helpers ———

-- The border between two different teams: AB, AC or BC.
create function simcluster.border_of(p_one text, p_two text)
returns text
language sql
immutable
set search_path = ''
as $$
	select case when p_one < p_two then p_one || p_two else p_two || p_one end;
$$;

-- Which week of a season a moment falls in, counting from 1.
create function simcluster.season_week(p_starts timestamptz, p_at timestamptz)
returns integer
language sql
immutable
set search_path = ''
as $$
	select (floor(extract(epoch from (p_at - p_starts)) / 604800))::integer + 1;
$$;

-- How many weeks a season has: the last may be short.
create function simcluster.season_weeks(p_starts timestamptz, p_ends timestamptz)
returns integer
language sql
immutable
set search_path = ''
as $$
	select greatest(ceil(extract(epoch from (p_ends - p_starts)) / 604800)::integer, 1);
$$;

-- ——— Running a season (service role, or the SQL editor) ———

-- Make a season and freeze its teams from the Map's communities as they
-- are now. Make it ahead of time: the pairs already following each other
-- are noted when it starts, from the graph as it stood then.
create function simcluster.start_season(
	p_id text,
	p_name text,
	p_starts timestamptz,
	p_ends timestamptz,
	p_shown boolean default false,
	p_targets jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
	n integer;
begin
	insert into simcluster.seasons (id, name, starts_at, ends_at, shown, targets)
	values (p_id, p_name, p_starts, p_ends, coalesce(p_shown, false), coalesce(p_targets, '{}'::jsonb));

	insert into simcluster.season_roster (season, did, team)
	select p_id, a.did, a.community
	from simcluster.accounts a
	where a.member and a.community in ('A', 'B', 'C');
	get diagnostics n = row_count;

	return jsonb_build_object(
		'season', p_id,
		'roster', n,
		'teams', coalesce(
			(select jsonb_object_agg(r.team, r.n) from (
				select team, count(*) as n from simcluster.season_roster where season = p_id group by team
			) r),
			'{}'::jsonb
		)
	);
end;
$$;

-- Change a season's name, end, targets or whether the site shows it. A
-- null leaves that one as it is.
create function simcluster.update_season(
	p_id text,
	p_name text default null,
	p_ends timestamptz default null,
	p_shown boolean default null,
	p_targets jsonb default null
)
returns simcluster.seasons
language sql
set search_path = ''
as $$
	update simcluster.seasons
	set name = coalesce(p_name, name),
		ends_at = coalesce(p_ends, ends_at),
		shown = coalesce(p_shown, shown),
		targets = coalesce(p_targets, targets)
	where id = p_id
	returning *;
$$;

-- Leave an account out, or let it back in, by hand. Leaving out deletes
-- its crossings straight away. Letting back in only ends a hand-made
-- opt-out: one made by a record lasts until the record is deleted. Back
-- in, only what it does from then on counts. Returns whether it is out.
create function simcluster.set_optout(p_did text, p_out boolean default true)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
	if p_out then
		insert into simcluster.optouts (did, at, source) values (p_did, now(), 'admin')
		on conflict (did) do update
		set at = excluded.at, back_at = null, source = excluded.source
		where simcluster.optouts.back_at is not null;
		delete from simcluster.crossings where a = p_did or b = p_did;
	else
		update simcluster.optouts set back_at = now()
		where did = p_did and source = 'admin' and back_at is null;
	end if;
	return exists (select 1 from simcluster.optouts where did = p_did and back_at is null);
end;
$$;

-- What the daily read found in one account's repo: whether it has an
-- opt-out record (p_has), made when (p_made). Catches records the stream
-- missed, as while the consumer was away for longer than Jetstream keeps.
-- The stream wins a race: a change it saw after the listing began
-- (p_started) is left alone. Returns whether the account is out.
create function simcluster.reconcile_optout(
	p_did text,
	p_has boolean,
	p_made timestamptz default null,
	p_started timestamptz default now()
)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
	if p_has then
		insert into simcluster.optouts (did, at, source)
		values (p_did, least(coalesce(p_made, now()), now()), 'record')
		on conflict (did) do update
		set at = excluded.at, back_at = null, source = excluded.source
		where simcluster.optouts.back_at is not null and simcluster.optouts.back_at < p_started;
		if exists (select 1 from simcluster.optouts where did = p_did and back_at is null) then
			delete from simcluster.crossings where a = p_did or b = p_did;
		end if;
	else
		update simcluster.optouts set back_at = now()
		where did = p_did and source = 'record' and back_at is null and at < p_started;
	end if;
	return exists (select 1 from simcluster.optouts where did = p_did and back_at is null);
end;
$$;

-- The pairs on different teams who followed each other when the season
-- started, as the graph stood then: follows made by then and not gone by
-- then. Follows gone more than 30 days ago are no longer kept, so a season
-- made long after it started notes its ties less exactly.
create function simcluster.snapshot_ties(p_season text)
returns integer
language plpgsql
set search_path = ''
as $$
declare
	t timestamptz;
	n integer;
begin
	select starts_at into t from simcluster.seasons where id = p_season;
	delete from simcluster.season_ties where season = p_season;
	insert into simcluster.season_ties (season, a, b)
	select distinct p_season, least(f.actor, f.subject), greatest(f.actor, f.subject)
	from simcluster.graph_records f
	join simcluster.graph_records back
		on back.kind = 'follow' and back.actor = f.subject and back.subject = f.actor
	join simcluster.season_roster ra on ra.season = p_season and ra.did = f.actor
	join simcluster.season_roster rb on rb.season = p_season and rb.did = f.subject
	where f.kind = 'follow'
		and ra.team <> rb.team
		and coalesce(f.made_at, f.seen_at) <= t and (f.gone_at is null or f.gone_at > t)
		and coalesce(back.made_at, back.seen_at) <= t and (back.gone_at is null or back.gone_at > t);
	get diagnostics n = row_count;
	return n;
end;
$$;

-- ——— The clock (service role, from the consumer, every minute) ———

-- Reads what events has gained since the last call: opt-out records, and,
-- for every season that is on (or ended in the last day, for stragglers),
-- replies and follows that make crossings. Each call reads at most p_limit
-- events per season past where it got to, and reads the last 10,000 again,
-- so rows written out of order by a backfill running beside the stream are
-- not missed. Writing a crossing twice stores it once.
create function simcluster.crossings_tick(p_limit integer default 20000, p_now timestamptz default now())
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
	overlap constant bigint := 10000;
	st simcluster.crossings_state;
	s simcluster.seasons;
	top bigint;
	low bigint;
	upto bigint;
	opted integer := 0;
	unopted integer := 0;
	purged integer := 0;
	exchanges integer;
	mutuals integer;
	done jsonb := '[]'::jsonb;
begin
	select max(id) into top from simcluster.events;
	if top is null then
		return jsonb_build_object('waiting', 'no events yet');
	end if;
	select * into st from simcluster.crossings_state where id;

	-- Opt-out records. An account whose newest record is a create is out
	-- from then; one whose newest is a delete came back then, having gone
	-- out at its newest create (which may be in the same read).
	low := greatest(st.optouts_through, coalesce((select min(id) from simcluster.events), 1) - 1);
	upto := least(top, low + p_limit);
	with seen as (
		select e.actor,
			(array_agg(e.op order by e.id desc))[1] as last_op,
			max(e.at) filter (where e.op <> 'delete') as went_at,
			max(e.at) filter (where e.op = 'delete') as back_at
		from simcluster.events e
		where e.id > greatest(low - overlap, 0) and e.id <= upto
			and e.collection = 'net.simcluster.optout'
		group by e.actor
	),
	gone_out as (
		insert into simcluster.optouts (did, at, source)
		select x.actor, x.went_at, 'record' from seen x where x.last_op <> 'delete'
		on conflict (did) do update
		set at = excluded.at, back_at = null, source = excluded.source
		where simcluster.optouts.back_at is not null
		returning 1
	),
	out_and_back as (
		insert into simcluster.optouts (did, at, back_at, source)
		select x.actor, x.went_at, x.back_at, 'record'
		from seen x
		where x.last_op = 'delete' and x.went_at is not null
		on conflict (did) do update
		set at = excluded.at, back_at = excluded.back_at
		where simcluster.optouts.source = 'record'
			and (simcluster.optouts.back_at is null or simcluster.optouts.back_at < excluded.back_at)
		returning 1
	),
	came_back as (
		update simcluster.optouts o
		set back_at = x.back_at
		from seen x
		where o.did = x.actor and x.last_op = 'delete' and x.went_at is null
			and o.source = 'record' and o.back_at is null
		returning 1
	)
	select (select count(*) from gone_out),
		(select count(*) from out_and_back) + (select count(*) from came_back)
	into opted, unopted;

	-- Crossings with anyone out, or from before they came back, go.
	delete from simcluster.crossings c
	where simcluster.left_out(c.a, c.at) or simcluster.left_out(c.b, c.at);
	get diagnostics purged = row_count;

	update simcluster.crossings_state set optouts_through = upto, ticked_at = p_now where id;

	for s in
		select * from simcluster.seasons
		where starts_at <= p_now and p_now < ends_at + interval '1 day'
		order by starts_at
	loop
		if s.ties_at is null then
			perform simcluster.snapshot_ties(s.id);
			update simcluster.seasons set ties_at = p_now where id = s.id;
		end if;

		-- Nothing in events from before the season's week before it matters.
		low := greatest(
			s.through_id,
			coalesce(
				(select min(e.id) from simcluster.events e where e.at >= s.starts_at - interval '7 days'),
				top + 1
			) - 1
		);
		upto := least(top, low + p_limit);

		-- Exchanges: a reply across a border, answered by a reply the other
		-- way within 7 days. It is complete when the later of the two was
		-- made, and counts in that week.
		with batch as (
			select e.actor, e.subject, e.at, ra.team as actor_team, rb.team as subject_team
			from simcluster.events e
			join simcluster.season_roster ra on ra.season = s.id and ra.did = e.actor
			join simcluster.season_roster rb on rb.season = s.id and rb.did = e.subject
			where e.id > greatest(low - overlap, 0) and e.id <= upto
				and e.op = 'create' and e.kind = 'reply'
				and e.at >= s.starts_at and e.at < s.ends_at
				and ra.team <> rb.team
				and not simcluster.left_out(e.actor, e.at) and not simcluster.left_out(e.subject, e.at)
		),
		answered as (
			select b.actor, b.subject, b.actor_team, b.subject_team, greatest(b.at, back.at) as at
			from batch b
			cross join lateral (
				select r.at
				from simcluster.events r
				where r.actor = b.subject and r.subject = b.actor
					and r.op = 'create' and r.kind = 'reply'
					and r.at >= greatest(s.starts_at, b.at - interval '7 days')
					and r.at <= b.at + interval '7 days'
					and r.at < s.ends_at
					and not simcluster.left_out(r.actor, r.at) and not simcluster.left_out(r.subject, r.at)
				order by abs(extract(epoch from (r.at - b.at))), r.at
				limit 1
			) back
		),
		paired as (
			select simcluster.season_week(s.starts_at, x.at) as week,
				least(x.actor, x.subject) as a, greatest(x.actor, x.subject) as b,
				simcluster.border_of(x.actor_team, x.subject_team) as border, x.at
			from answered x
		)
		insert into simcluster.crossings (season, week, a, b, border, how, at, fresh)
		select distinct on (p.week, p.a, p.b)
			s.id, p.week, p.a, p.b, p.border, 'exchange', p.at,
			not exists (select 1 from simcluster.season_ties t where t.season = s.id and t.a = p.a and t.b = p.b)
		from paired p
		order by p.week, p.a, p.b, p.at
		on conflict do nothing;
		get diagnostics exchanges = row_count;

		-- New mutuals: a follow across a border while the other already
		-- follows back, between two who were not mutuals at the start. It
		-- is complete when the second of the two follows was made.
		with batch as (
			select e.actor, e.subject, e.rkey, e.at, ra.team as actor_team, rb.team as subject_team
			from simcluster.events e
			join simcluster.season_roster ra on ra.season = s.id and ra.did = e.actor
			join simcluster.season_roster rb on rb.season = s.id and rb.did = e.subject
			where e.id > greatest(low - overlap, 0) and e.id <= upto
				and e.op = 'create' and e.kind = 'follow'
				and e.at >= s.starts_at and e.at < s.ends_at
				and ra.team <> rb.team
				and not simcluster.left_out(e.actor, e.at) and not simcluster.left_out(e.subject, e.at)
				and exists (
					select 1 from simcluster.graph_records mine
					where mine.actor = e.actor and mine.kind = 'follow' and mine.rkey = e.rkey and mine.gone_at is null
				)
		),
		paired as (
			select simcluster.season_week(s.starts_at, x.at) as week,
				least(x.actor, x.subject) as a, greatest(x.actor, x.subject) as b,
				simcluster.border_of(x.actor_team, x.subject_team) as border, x.at
			from (
				select b.actor, b.subject, b.actor_team, b.subject_team,
					greatest(b.at, min(coalesce(g.made_at, g.seen_at))) as at
				from batch b
				join simcluster.graph_records g
					on g.kind = 'follow' and g.actor = b.subject and g.subject = b.actor and g.gone_at is null
				group by b.actor, b.subject, b.actor_team, b.subject_team, b.at
			) x
			where x.at < s.ends_at
		)
		insert into simcluster.crossings (season, week, a, b, border, how, at, fresh)
		select distinct on (p.week, p.a, p.b)
			s.id, p.week, p.a, p.b, p.border, 'mutual', p.at, true
		from paired p
		where not exists (select 1 from simcluster.season_ties t where t.season = s.id and t.a = p.a and t.b = p.b)
		order by p.week, p.a, p.b, p.at
		on conflict do nothing;
		get diagnostics mutuals = row_count;

		update simcluster.seasons set through_id = upto, processed_at = p_now where id = s.id;
		done := done || jsonb_build_object('season', s.id, 'exchanges', exchanges, 'mutuals', mutuals, 'through', upto);
	end loop;

	return jsonb_build_object(
		'opted_out', opted,
		'opted_in', unopted,
		'purged', purged,
		'seasons', done
	);
end;
$$;

-- ——— Reading (anyone) ———

-- A season as the site shows it: its teams' sizes, the three bridges, and
-- each week's turnout. Team totals only: it names no account. p_season
-- picks a season by id; without it, the season on now, else the next one,
-- else the last. Only seasons marked shown.
create function simcluster.crossings_board(p_season text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
	s simcluster.seasons;
	t timestamptz := now();
	weeks integer;
	this_week integer;
	state text;
begin
	if p_season is not null then
		select * into s from simcluster.seasons where id = p_season and shown;
	else
		select * into s from simcluster.seasons
		where shown
		order by
			case when starts_at <= t and t < ends_at then 0 when starts_at > t then 1 else 2 end,
			case when starts_at > t then starts_at end asc,
			ends_at desc
		limit 1;
	end if;

	if s.id is null then
		return jsonb_build_object(
			'at', t,
			'fresh', coalesce((select x.heartbeat_at > t - interval '3 minutes' from simcluster.status x), false),
			'seasons', coalesce((
				select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'starts_at', starts_at, 'ends_at', ends_at) order by starts_at desc)
				from simcluster.seasons where shown
			), '[]'::jsonb),
			'season', null
		);
	end if;

	weeks := simcluster.season_weeks(s.starts_at, s.ends_at);
	state := case when t < s.starts_at then 'upcoming' when t < s.ends_at then 'on' else 'over' end;
	this_week := case state
		when 'upcoming' then 0
		when 'on' then least(simcluster.season_week(s.starts_at, t), weeks)
		else weeks
	end;

	return jsonb_build_object(
		'at', t,
		'fresh', coalesce((select x.heartbeat_at > t - interval '3 minutes' from simcluster.status x), false),
		'seasons', coalesce((
			select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'starts_at', starts_at, 'ends_at', ends_at) order by starts_at desc)
			from simcluster.seasons where shown
		), '[]'::jsonb),
		'season', jsonb_build_object(
			'id', s.id,
			'name', s.name,
			'starts_at', s.starts_at,
			'ends_at', s.ends_at,
			'state', state,
			'week', this_week,
			'weeks', weeks,
			'through', s.processed_at,
			'teams', (
				select jsonb_build_object(
					'A', count(*) filter (where r.team = 'A'),
					'B', count(*) filter (where r.team = 'B'),
					'C', count(*) filter (where r.team = 'C')
				)
				from simcluster.season_roster r
				where r.season = s.id
					and not exists (select 1 from simcluster.optouts o where o.did = r.did and o.back_at is null)
			),
			'bridges', (
				with firsts as (
					select distinct on (c.a, c.b) c.border, c.week, c.fresh
					from simcluster.crossings c
					where c.season = s.id
					order by c.a, c.b, c.week
				)
				select jsonb_agg(jsonb_build_object(
					'border', d.border,
					'planks', coalesce((select sum(case when f.fresh then 2 else 1 end) from firsts f where f.border = d.border), 0),
					'pairs', (select count(*) from firsts f where f.border = d.border),
					'fresh', (select count(*) from firsts f where f.border = d.border and f.fresh),
					'target', case when jsonb_typeof(s.targets -> d.border) = 'number' then s.targets -> d.border end,
					'weeks', (
						select jsonb_agg(coalesce((
							select sum(case when f.fresh then 2 else 1 end) from firsts f where f.border = d.border and f.week = w
						), 0) order by w)
						from generate_series(1, weeks) as w
					)
				) order by d.border)
				from (values ('AB'), ('AC'), ('BC')) as d(border)
			),
			'turnout', coalesce((
				with people as (
					select c.week, c.a as did from simcluster.crossings c where c.season = s.id
					union
					select c.week, c.b from simcluster.crossings c where c.season = s.id
				)
				select jsonb_agg(jsonb_build_object(
					'week', w,
					'crossed', (
						select jsonb_build_object(
							'A', count(*) filter (where r.team = 'A'),
							'B', count(*) filter (where r.team = 'B'),
							'C', count(*) filter (where r.team = 'C')
						)
						from people p
						join simcluster.season_roster r on r.season = s.id and r.did = p.did
						where p.week = w
					)
				) order by w)
				from generate_series(1, greatest(this_week, 0)) as w
				where this_week > 0
			), '[]'::jsonb)
		)
	);
end;
$$;

-- ——— Who may do what ———

alter table simcluster.seasons enable row level security;
alter table simcluster.season_roster enable row level security;
alter table simcluster.season_ties enable row level security;
alter table simcluster.crossings enable row level security;
alter table simcluster.optouts enable row level security;
alter table simcluster.crossings_state enable row level security;

create policy "public read" on simcluster.seasons for select to anon, authenticated using (true);

revoke all on simcluster.seasons, simcluster.season_roster, simcluster.season_ties,
	simcluster.crossings, simcluster.optouts, simcluster.crossings_state
	from anon, authenticated;
grant select on simcluster.seasons to anon, authenticated;
grant select, insert, update, delete on simcluster.seasons, simcluster.season_roster,
	simcluster.season_ties, simcluster.crossings, simcluster.optouts, simcluster.crossings_state
	to service_role;

revoke all on function simcluster.border_of(text, text) from public;
revoke all on function simcluster.left_out(text, timestamptz) from public;
revoke all on function simcluster.season_week(timestamptz, timestamptz) from public;
revoke all on function simcluster.season_weeks(timestamptz, timestamptz) from public;
revoke all on function simcluster.start_season(text, text, timestamptz, timestamptz, boolean, jsonb) from public;
revoke all on function simcluster.update_season(text, text, timestamptz, boolean, jsonb) from public;
revoke all on function simcluster.set_optout(text, boolean) from public;
revoke all on function simcluster.reconcile_optout(text, boolean, timestamptz, timestamptz) from public;
revoke all on function simcluster.snapshot_ties(text) from public;
revoke all on function simcluster.crossings_tick(integer, timestamptz) from public;
revoke all on function simcluster.crossings_board(text) from public;

grant execute on function simcluster.border_of(text, text) to service_role;
grant execute on function simcluster.left_out(text, timestamptz) to service_role;
grant execute on function simcluster.season_week(timestamptz, timestamptz) to service_role;
grant execute on function simcluster.season_weeks(timestamptz, timestamptz) to service_role;
grant execute on function simcluster.start_season(text, text, timestamptz, timestamptz, boolean, jsonb) to service_role;
grant execute on function simcluster.update_season(text, text, timestamptz, boolean, jsonb) to service_role;
grant execute on function simcluster.set_optout(text, boolean) to service_role;
grant execute on function simcluster.reconcile_optout(text, boolean, timestamptz, timestamptz) to service_role;
grant execute on function simcluster.snapshot_ties(text) to service_role;
grant execute on function simcluster.crossings_tick(integer, timestamptz) to service_role;
grant execute on function simcluster.crossings_board(text) to anon, authenticated, service_role;

commit;
