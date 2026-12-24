-- How much the site itself is used: how often each room is opened, by about
-- how many browsers, and how much is written in it, a day at a time.
-- docs/usage.md says what is counted and what the numbers can't tell you.
--
-- Run once, after 010_news_counts.sql, in the SQL editor or with the Supabase
-- MCP's apply_migration. It adds two tables and three functions, and changes
-- nothing that is there. The site and the consumer go on working without it,
-- and count nothing.
--
-- Only totals are kept. A row says that so many opened a room that day: not
-- who, when, from where, or what else they opened. The rooms are for members
-- and who the members are isn't public, so nothing here could say it, and the
-- tables can't be read with the public key either.
--
-- Two sources, trusted differently. Visits are what browsers say, through a
-- function anyone can call with the public key, so someone could make the
-- number bigger if they cared to. What is written comes from the consumer,
-- which has checked that each write is from the member it says it is.

begin;

create table simcluster.site_visits (
	day date not null,
	place text not null,
	who text not null check (who in ('member', 'visitor')),
	opens bigint not null default 0,
	day_firsts bigint not null default 0,
	month_firsts bigint not null default 0,
	primary key (day, place, who)
);
comment on table simcluster.site_visits is
	'How often each place on the site was opened each UTC day, by members and by everyone else (visitor). Totals only, as browsers report them: nothing here says who. Kept for good. Not public.';
comment on column simcluster.site_visits.place is 'A room''s id, home, elsewhere (any other page), or site: the site as a whole, once each time it is loaded.';
comment on column simcluster.site_visits.opens is 'Times it was opened. Moving about inside a room counts once.';
comment on column simcluster.site_visits.day_firsts is 'Of those, how many were that browser''s first there that UTC day: about how many people came, with someone on a phone and a laptop counted twice.';
comment on column simcluster.site_visits.month_firsts is 'Of those, how many were that browser''s first there that calendar month. Added up over a month, about how many people came in it.';

create table simcluster.site_writes (
	day date not null,
	room text not null,
	what text not null,
	n bigint not null default 0,
	primary key (day, room, what)
);
comment on table simcluster.site_writes is
	'How much members wrote in each room each UTC day, and of what sort: for the chat, the channel; elsewhere a poll, a comment and so on (news_whats()). ? where the page didn''t say. Totals only: not who wrote, or what. Counted by the consumer from the relays it has checked. Kept for good. Not public.';

-- What a visit can be to. The site's rooms are ROOMS and CLOSED_ROOMS in
-- src/lib/rooms.ts, and src/lib/usage/usage.test.ts checks that they are all here.
create function simcluster.site_places()
returns text[]
language sql
immutable
set search_path = ''
as $$
	select array[
		'site', 'home', 'elsewhere',
		'chat', 'feed', 'listening', 'redthat', 'map', 'arcade', 'icebreakers', 'polls',
		'directory', 'whiteboard', 'rainshare', 'forge', 'landmarks', 'photos', 'forum'
	];
$$;

-- A browser has opened somewhere: [{place, who, day, month}], one place or
-- two (the site, and where in it). A place that isn't in the list, from a page
-- newer than this, is passed over. It answers nothing, and there is a row at
-- most for each place, day and who, so it can't be used to fill the table.
create function simcluster.site_opened(p_items jsonb)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
	if jsonb_typeof(p_items) is distinct from 'array'
		or jsonb_array_length(p_items) not between 1 and 2 then
		raise exception 'A visit is to one place or two.' using errcode = '22023';
	end if;
	insert into simcluster.site_visits as v (day, place, who, opens, day_firsts, month_firsts)
	select distinct on (i ->> 'place', i ->> 'who')
		(now() at time zone 'UTC')::date, i ->> 'place', i ->> 'who', 1,
		case when i -> 'day' = 'true' then 1 else 0 end,
		case when i -> 'month' = 'true' then 1 else 0 end
	from jsonb_array_elements(p_items) as i
	where i ->> 'place' = any (simcluster.site_places())
		and i ->> 'who' in ('member', 'visitor')
	-- In one order, so that two visits at once wait for each other rather than lock.
	order by i ->> 'place', i ->> 'who'
	on conflict (day, place, who) do update set
		opens = v.opens + 1,
		day_firsts = v.day_firsts + excluded.day_firsts,
		month_firsts = v.month_firsts + excluded.month_firsts;
end;
$$;

-- What the consumer found was written: [{room, what}], one for each write.
create function simcluster.site_wrote(p_items jsonb)
returns void
language sql
volatile
set search_path = ''
as $$
	insert into simcluster.site_writes as w (day, room, what, n)
	select (now() at time zone 'UTC')::date, i ->> 'room', coalesce(i ->> 'what', '?'), count(*)
	from jsonb_array_elements(p_items) as i
	where i ->> 'room' is not null
	group by 2, 3
	order by 2, 3
	on conflict (day, room, what) do update set n = w.n + excluded.n;
$$;

-- ── Who may do what ──

alter table simcluster.site_visits enable row level security;
alter table simcluster.site_writes enable row level security;
revoke all on simcluster.site_visits, simcluster.site_writes from anon, authenticated;
grant select, insert, update, delete on simcluster.site_visits, simcluster.site_writes to service_role;

revoke all on function simcluster.site_places() from public;
revoke all on function simcluster.site_opened(jsonb) from public;
revoke all on function simcluster.site_wrote(jsonb) from public;
grant execute on function simcluster.site_places() to service_role;
grant execute on function simcluster.site_opened(jsonb) to anon, authenticated, service_role;
grant execute on function simcluster.site_wrote(jsonb) to service_role;

commit;
