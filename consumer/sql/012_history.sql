-- Two things a long history needs and 001 doesn't keep: which group each
-- account was in and when, and what each account did each day.
-- docs/consumer.md, "Looking back", says how to read them.
--
-- Run once, after 001_simcluster.sql, in the SQL editor or with the Supabase
-- MCP's apply_migration. It adds two tables and two functions, and replaces
-- one function of 001's, rollup_day(). The consumer needs no change for it.
--
-- group_history. daily_flows, daily_records and activity are kept under the
-- groups' names (A, B2), and those names are only what the saved graph's code
-- called them that day. When the graph is rebuilt an account can move, and a
-- name can come to mean other people. This keeps who was in what, from when
-- until when, so an old count can be read with the groups it was made from.
--
-- daily_accounts. What an account did is in events for 7 days, and after that
-- only in closeness, as a total for the 7 days before each day. This keeps a
-- row a day. It holds no more than anyone could count from the accounts' own
-- public records, and leaves out blocks, which the site shows by group only.

begin;

-- ── Which group, and when ──

create table simcluster.group_history (
	did text not null,
	community text not null,
	subgroup text,
	since timestamptz not null,
	until timestamptz,
	primary key (did, since)
);
comment on table simcluster.group_history is
	'Which community and subgroup of the Map each account was in, and when: a row each time the saved graph puts it somewhere else. until is null for where it is now, and an account the graph no longer has keeps its last row, ended. Written by a trigger on accounts. A day in daily_flows, daily_records or activity uses the groups as they were when it was counted. Kept for good. Public read.';
comment on column simcluster.group_history.since is 'When the consumer wrote it, which is soon after a rebuilt graph is deployed. For the first graph, when the consumer first ran, though the days counted before that (from 14 December 2026) use it too.';

create index group_history_since on simcluster.group_history (since);

create function simcluster.keep_group()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
	-- Moved twice in one transaction: only where it ended up is kept.
	delete from simcluster.group_history where did = new.did and since = now();
	update simcluster.group_history set until = now() where did = new.did and until is null;
	if new.community is not null then
		insert into simcluster.group_history (did, community, subgroup, since)
		values (new.did, new.community, new.subgroup, now());
	end if;
	return null;
end;
$$;

create trigger keep_group_new
	after insert on simcluster.accounts
	for each row when (new.community is not null)
	execute function simcluster.keep_group();

create trigger keep_group_moved
	after update of community, subgroup on simcluster.accounts
	for each row when (
		(old.community, old.subgroup) is distinct from (new.community, new.subgroup)
	)
	execute function simcluster.keep_group();

-- Where everyone is now, from when each was added. In the site's own project
-- the groups hadn't changed between the first run and this file: the flows of
-- 21 to 23 December 2026, counted again on the 24th, came out the same.
insert into simcluster.group_history (did, community, subgroup, since)
select a.did, a.community, a.subgroup, a.added_at
from simcluster.accounts a
where a.community is not null;

-- ── What each account did, a day at a time ──

create table simcluster.daily_accounts (
	day date not null,
	did text not null,
	member boolean not null,
	records integer not null,
	posts integer not null,
	replies integer not null,
	quotes integer not null,
	reposts integer not null,
	likes integer not null,
	follows integer not null,
	given integer not null,
	got integer not null,
	primary key (day, did)
);
comment on table simcluster.daily_accounts is
	'What each tracked account did each UTC day, zeros included: a day with no row is one it wasn''t tracked. Days before the consumer started come from the backfill, which reads only posts, reposts, likes, follows and blocks. Blocks aren''t counted apart. Kept for good. Public read.';
comment on column simcluster.daily_accounts.member is 'Whether it had either label when the day was counted.';
comment on column simcluster.daily_accounts.records is 'Records of any tracked collection it made, changed or deleted.';
comment on column simcluster.daily_accounts.posts is 'Posts that are neither a reply nor a quote. replies, quotes, reposts, likes and follows are the rest it made, of or to anyone. What it deleted later still counts.';
comment on column simcluster.daily_accounts.given is 'Replies, quotes, mentions, reposts and likes it gave members, as closeness counts them.';
comment on column simcluster.daily_accounts.got is 'The same, got from members.';

create index daily_accounts_did on simcluster.daily_accounts (did, day);

create function simcluster.rollup_accounts(p_day date)
returns integer
language plpgsql
set search_path = ''
as $$
declare
	day_start timestamptz := p_day::timestamp at time zone 'UTC';
	day_end timestamptz := (p_day + 1)::timestamp at time zone 'UTC';
	n integer;
begin
	delete from simcluster.daily_accounts where day = p_day;
	insert into simcluster.daily_accounts
		(day, did, member, records, posts, replies, quotes, reposts, likes, follows, given, got)
	with made as (
		select e.actor as did, count(*) as records,
			count(*) filter (where e.kind = 'post') as posts,
			count(*) filter (where e.kind = 'reply') as replies,
			count(*) filter (where e.kind = 'quote') as quotes,
			count(*) filter (where e.kind = 'repost') as reposts,
			count(*) filter (where e.kind = 'like') as likes,
			count(*) filter (where e.kind = 'follow') as follows
		from simcluster.events e
		where e.at >= day_start and e.at < day_end
		group by e.actor
	),
	between_them as (
		select i.actor, i.subject, i.actor_member, i.subject_member
		from simcluster.interactions i
		where i.at >= day_start and i.at < day_end
			and i.kind in ('reply', 'quote', 'mention', 'repost', 'like')
	),
	given as (
		select b.actor as did, count(*) as n from between_them b where b.subject_member group by b.actor
	),
	got as (
		select b.subject as did, count(*) as n from between_them b where b.actor_member group by b.subject
	)
	select p_day, a.did, a.member, coalesce(m.records, 0),
		coalesce(m.posts, 0), coalesce(m.replies, 0), coalesce(m.quotes, 0),
		coalesce(m.reposts, 0), coalesce(m.likes, 0), coalesce(m.follows, 0),
		coalesce(given.n, 0), coalesce(got.n, 0)
	from simcluster.accounts a
	left join made m on m.did = a.did
	left join given on given.did = a.did
	left join got on got.did = a.did
	-- An account added since has a row only where something is known of it.
	where a.added_at < day_end or m.did is not null or got.did is not null;
	get diagnostics n = row_count;
	return n;
end;
$$;

-- 001's, with a row for each account as well.
create or replace function simcluster.rollup_day(p_day date)
returns integer
language plpgsql
set search_path = ''
as $$
declare
	day_start timestamptz := p_day::timestamp at time zone 'UTC';
	day_end timestamptz := (p_day + 1)::timestamp at time zone 'UTC';
	n integer;
begin
	delete from simcluster.daily_flows where day = p_day;
	insert into simcluster.daily_flows (day, kind, from_group, to_group, n, actors)
	select p_day, i.kind, i.actor_group, i.subject_group, count(*), count(distinct i.actor)
	from simcluster.interactions i
	where i.at >= day_start and i.at < day_end
	group by i.kind, i.actor_group, i.subject_group;
	get diagnostics n = row_count;

	delete from simcluster.daily_records where day = p_day;
	insert into simcluster.daily_records (day, grp, collection, records, actors)
	select p_day, coalesce(a.subgroup, a.community, '?'), e.collection, count(*), count(distinct e.actor)
	from simcluster.events e
	join simcluster.accounts a on a.did = e.actor
	where e.at >= day_start and e.at < day_end
	group by 2, 3;

	perform simcluster.rollup_accounts(p_day);

	return n;
end;
$$;

-- ── Who may do what ──

alter table simcluster.group_history enable row level security;
alter table simcluster.daily_accounts enable row level security;

create policy "public read" on simcluster.group_history for select to anon, authenticated using (true);
create policy "public read" on simcluster.daily_accounts for select to anon, authenticated using (true);

revoke all on simcluster.group_history, simcluster.daily_accounts from anon, authenticated;
grant select on simcluster.group_history, simcluster.daily_accounts to anon, authenticated;
grant select, insert, update, delete on simcluster.group_history, simcluster.daily_accounts to service_role;

revoke all on function simcluster.keep_group() from public;
revoke all on function simcluster.rollup_accounts(date) from public;
grant execute on function simcluster.rollup_accounts(date) to service_role;

-- The whole days events still has in full, up to the last one rolled up. The
-- days before those are gone, but for what closeness has of them.
do $$
declare
	today date := (now() at time zone 'UTC')::date;
	d date;
begin
	for d in
		select g::date
		from simcluster.status s,
			generate_series((today - 6)::timestamp, least(s.rolled_through, today - 1)::timestamp, interval '1 day') as g
	loop
		perform simcluster.rollup_accounts(d);
	end loop;
end;
$$;

commit;
