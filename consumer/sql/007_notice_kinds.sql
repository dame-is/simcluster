-- Finer choices for what someone is told of: each kind of thing about them on
-- its own, everything in a room, and a digest. docs/push.md, "What a device
-- can ask for", and docs/messages.md say how they fit together.
--
-- Run once, after 006_dm.sql, in the SQL editor or with the Supabase MCP's
-- apply_migration. It adds a table and seven functions, lets the two tables of
-- choices hold the finer kinds, and replaces seven functions of 004's and
-- 006's. What was chosen before it stays as it was, and the site and the
-- consumer from before it go on working with it in place.
--
-- The kinds, for a device (push_subscriptions) and for Bluesky messages
-- (dm_people) alike:
--
--   mentions       mentions, and calls to the chat
--   replies        replies to them
--   comments       comments on their polls
--   rooms          all three of those, and what it has always meant
--   announcements  what the site's announcers post
--   room:<room>    everything in that room, at most once an hour
--   digest:daily, digest:weekly
--                  what they have missed since they were last on the site
--
-- A device can have bluesky as well (004).
--
-- What this keeps for those last two. A member's browser says that they have
-- written in a room, with no words. What is put down is only, for each person
-- who asked, which rooms have something new, and for a digest how many replies
-- and the like they weren't told of at the time: not who wrote, or what. It is
-- let go of when that person is on the site, or once they have been told.

begin;

-- ——— The kinds ———

create function simcluster.notice_kinds()
returns text[]
language sql
immutable
set search_path = ''
as $$
	select array[
		'rooms', 'mentions', 'replies', 'comments', 'announcements',
		'room:chat', 'room:polls', 'room:icebreakers', 'room:whiteboard',
		'room:arcade', 'room:photos', 'room:rainshare',
		'digest:daily', 'digest:weekly'
	];
$$;

-- The kind that something about someone is, by why it is.
create function simcluster.notice_about(p_why text)
returns text
language sql
immutable
set search_path = ''
as $$
	select case
		when p_why in ('call', 'mention') then 'mentions'
		when p_why in ('reply', 'thread-reply', 'answer-reply') then 'replies'
		when p_why = 'comment' then 'comments'
	end;
$$;

-- Whether someone with these kinds is told of it as it happens.
create function simcluster.notice_wanted(p_kinds text[], p_why text)
returns boolean
language sql
immutable
set search_path = ''
as $$
	select coalesce('rooms' = any (p_kinds) or simcluster.notice_about(p_why) = any (p_kinds), false);
$$;

-- How often someone with these kinds has a digest, or null for never.
create function simcluster.digest_every(p_kinds text[])
returns text
language sql
immutable
set search_path = ''
as $$
	select case when 'digest:daily' = any (p_kinds) then 'day' when 'digest:weekly' = any (p_kinds) then 'week' end;
$$;

-- When digests last went: at 16:00 UTC, which is the day in Europe and the
-- Americas both, every day or every Friday.
create function simcluster.digest_time(p_every text, p_now timestamptz)
returns timestamptz
language sql
immutable
set search_path = ''
as $$
	select case p_every
		when 'day' then date_trunc('day', p_now at time zone 'UTC' - interval '16 hours') + interval '16 hours'
		when 'week' then date_trunc('week', p_now at time zone 'UTC' - interval '4 days 16 hours') + interval '4 days 16 hours'
	end at time zone 'UTC';
$$;

alter table simcluster.push_subscriptions drop constraint push_subscriptions_kinds_check;
alter table simcluster.push_subscriptions add constraint push_subscriptions_kinds_check
	check (kinds <@ (simcluster.notice_kinds() || array['bluesky']));
alter table simcluster.dm_people drop constraint dm_people_kinds_check;
alter table simcluster.dm_people add constraint dm_people_kinds_check
	check (kinds <@ simcluster.notice_kinds() and cardinality(kinds) > 0);
alter table simcluster.dm_queue drop constraint dm_queue_kind_check;
alter table simcluster.dm_queue add constraint dm_queue_kind_check
	check (kind in ('rooms', 'announcements', 'news'));

comment on column simcluster.push_subscriptions.kinds is 'What it wants, of notice_kinds() and bluesky (replies, mentions, quotes and follows by the cluster''s accounts). All but announcements reach only the person it is tied to.';
comment on column simcluster.dm_people.kinds is 'What they want, of notice_kinds().';
comment on table simcluster.dm_queue is
	'News waiting to go to the people in dm_people: something about them in the rooms ({why, room, path}, never the words or whose they are), an announcement ({text, link}), rooms with something new ({rooms}), or a digest ({every, rooms, about}). Taken, and so deleted, as it is sent; let go after six hours. Not public.';

-- ——— Rooms with something new ———

create table simcluster.room_news (
	did text not null,
	via text not null check (via in ('push', 'dm')),
	every text not null check (every in ('hour', 'day', 'week')),
	rooms text[] not null default '{}',
	about jsonb not null default '{}',
	since timestamptz,
	told_at timestamptz,
	primary key (did, via, every)
);
comment on table simcluster.room_news is
	'For each person who asked for everything in a room (hour) or for a digest (day, week), on a device (push) or by Bluesky message (dm): the rooms with something new since they were last on the site or last told. Not who wrote there, or how much. Not public.';
comment on column simcluster.room_news.about is 'For a digest: how many mentions, replies and comments they had in that time, of the kinds they aren''t told of as they happen.';
comment on column simcluster.room_news.since is 'When the first of it was put down. Null with nothing.';
comment on column simcluster.room_news.told_at is 'When they were last told, so that it isn''t more than once an hour, or twice for one digest. The row goes an hour after, with nothing new.';

-- Take what is ready to tell people of this way. Everything in a room: a
-- quarter of an hour after the first of it, so that what is said together is
-- one message, and an hour after the last. Only the rooms they still want. A
-- digest: when it is time for one, if the first of it is half a day old by
-- then for a daily one and a day for a weekly, so that someone who was here
-- not long ago isn't sent one. When the consumer has been away past its time
-- by three hours it waits for the next. Cleared as it is taken.
create function simcluster.room_news_take(
	p_via text,
	p_limit integer default 100,
	p_now timestamptz default now()
)
returns table (did text, every text, rooms text[], about jsonb)
language plpgsql
volatile
set search_path = ''
as $$
begin
	delete from simcluster.room_news as n
	where n.since < p_now - case n.every when 'hour' then interval '6 hours' else interval '35 days' end
		or (n.since is null and coalesce(n.told_at < p_now - interval '1 hour', true));
	return query
	with ready as (
		select n.did, n.every, n.rooms, n.about from simcluster.room_news as n
		where n.via = p_via
			and case n.every
				when 'hour' then n.since <= p_now - interval '15 minutes'
					and coalesce(n.told_at <= p_now - interval '1 hour', true)
				else simcluster.digest_time(n.every, p_now) > p_now - interval '3 hours'
					and n.since <= simcluster.digest_time(n.every, p_now)
						- case n.every when 'day' then interval '12 hours' else interval '1 day' end
			end
		order by n.since
		limit p_limit
		for update skip locked
	),
	cleared as (
		update simcluster.room_news as n set rooms = '{}', about = '{}', since = null, told_at = p_now
		from ready as r
		where n.did = r.did and n.via = p_via and n.every = r.every
	),
	wants as (
		select d.did, d.kinds from simcluster.dm_people as d where p_via = 'dm' and d.standing = 'ok'
		union all
		select s.did, s.kinds from simcluster.push_subscriptions as s where p_via = 'push' and s.did is not null
	),
	still as (
		select r.did, r.every, r.about, array(
			select x.room from unnest(r.rooms) as x (room)
			where r.every <> 'hour'
				or exists (select 1 from wants as w where w.did = r.did and 'room:' || x.room = any (w.kinds))
			order by x.room
		) as rooms
		from ready as r
		where r.every = 'hour'
			or exists (select 1 from wants as w where w.did = r.did and simcluster.digest_every(w.kinds) = r.every)
	)
	select s.did, s.every, s.rooms, s.about from still as s
	where cardinality(s.rooms) > 0 or s.about <> '{}';
end;
$$;

-- They are on the site, or have been, so what is new there is not news to them.
create function simcluster.room_news_seen(p_did text)
returns void
language plpgsql
volatile
set search_path = ''
as $$
begin
	update simcluster.room_news set rooms = '{}', about = '{}', since = null where did = p_did and since is not null;
	delete from simcluster.dm_queue where did = p_did and kind = 'news';
end;
$$;

-- ——— The browser's calls, replaced ———

-- 004's, taking the finer kinds.
create or replace function simcluster.push_register(
	p_endpoint text,
	p_p256dh text,
	p_auth text,
	p_kinds text[],
	p_proof text default null,
	p_untie boolean default false
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
	wanted text[];
	kept simcluster.push_subscriptions;
begin
	if not simcluster.push_endpoint_ok(p_endpoint) then
		raise exception 'That isn''t a push service the site sends to.' using errcode = '22023';
	end if;
	if coalesce(p_p256dh !~ '^[A-Za-z0-9_-]{80,100}={0,2}$', true)
		or coalesce(p_auth !~ '^[A-Za-z0-9_-]{16,44}={0,2}$', true) then
		raise exception 'The subscription''s keys aren''t ones a browser makes.' using errcode = '22023';
	end if;
	if p_proof is not null
		and (length(p_proof) > 4096 or p_proof !~ '^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$') then
		raise exception 'The proof isn''t a token.' using errcode = '22023';
	end if;

	select coalesce(array_agg(distinct k order by k), '{}') into wanted
	from unnest(coalesce(p_kinds, '{}')) as k
	where k = any (simcluster.notice_kinds() || array['bluesky']);

	if not exists (select 1 from simcluster.push_subscriptions where endpoint = p_endpoint) then
		if (select count(*) from simcluster.push_subscriptions) >= 20000 then
			raise exception 'The site has as many devices as it can take just now.' using errcode = '53400';
		end if;
		if (select count(*) from simcluster.push_subscriptions
			where created_at > now() - interval '1 hour') >= 600 then
			raise exception 'Too many devices have asked in the last hour. Try again later.' using errcode = '53400';
		end if;
	end if;

	insert into simcluster.push_subscriptions as s (endpoint, p256dh, auth, kinds, proof)
	values (p_endpoint, p_p256dh, p_auth, wanted, p_proof)
	on conflict (endpoint) do update set
		p256dh = excluded.p256dh,
		kinds = excluded.kinds,
		did = case when p_untie then null else s.did end,
		proof = case when p_untie then excluded.proof else coalesce(excluded.proof, s.proof) end,
		refused = case when excluded.proof is not null or p_untie then null else s.refused end,
		failures = 0,
		updated_at = now()
	where s.auth = excluded.auth
	returning * into kept;

	if kept.endpoint is null then
		raise exception 'That subscription is kept with another secret.' using errcode = '42501';
	end if;
	return simcluster.push_standing(kept);
end;
$$;

-- 004's, taking three things more: a reply to an answer in Icebreakers, that
-- the writer has written in a room (news: which, and nothing about it), and
-- that they are on the site (here).
create or replace function simcluster.push_relay(p_proof text, p_items jsonb)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
	kept jsonb;
begin
	if p_proof is null or length(p_proof) > 4096
		or p_proof !~ '^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$' then
		raise exception 'The proof isn''t a token.' using errcode = '22023';
	end if;
	if jsonb_typeof(p_items) is distinct from 'array'
		or jsonb_array_length(p_items) not between 1 and 21 then
		raise exception 'A relay names twenty people at most, and a room.' using errcode = '22023';
	end if;

	select jsonb_agg(case i ->> 'why'
		when 'here' then jsonb_build_object('why', 'here')
		when 'news' then jsonb_build_object('why', 'news', 'room', i ->> 'room')
		else jsonb_build_object(
			'ref', i ->> 'ref', 'to', i ->> 'to', 'why', i ->> 'why', 'room', i ->> 'room', 'path', i ->> 'path'
		)
	end) into kept
	from jsonb_array_elements(p_items) as i
	where jsonb_typeof(i) = 'object'
		and (
			(i ->> 'why') = 'here'
			or ((i ->> 'why') = 'news' and 'room:' || (i ->> 'room') = any (simcluster.notice_kinds()))
			or (
				(i ->> 'ref') ~ '^did:[a-z]+:[a-zA-Z0-9._:%-]+/[a-z0-9]{13}$'
				and length(i ->> 'ref') <= 300
				and (i ->> 'to') ~ '^did:[a-z]+:[a-zA-Z0-9._:%-]+$'
				and length(i ->> 'to') <= 300
				and (i ->> 'why') in ('call', 'mention', 'reply', 'thread-reply', 'comment', 'answer-reply')
				and (i ->> 'room') in ('chat', 'forum', 'polls', 'icebreakers')
				and (i ->> 'path') ~ '^/([^/\\]|$)'
				and (i ->> 'path') !~ '[[:cntrl:][:space:]]'
				and length(i ->> 'path') <= 300
			)
		);
	if kept is null or jsonb_array_length(kept) <> jsonb_array_length(p_items) then
		raise exception 'Something in the relay isn''t one the site sends.' using errcode = '22023';
	end if;

	if (select count(*) from simcluster.push_relays) >= 5000
		or (select count(*) from simcluster.push_relays
			where created_at > now() - interval '1 minute') >= 300 then
		raise exception 'Too much is waiting to be passed on just now. Try again later.' using errcode = '53400';
	end if;

	insert into simcluster.push_relays (proof, items) values (p_proof, kept);
end;
$$;

-- 006's, taking the finer kinds.
create or replace function simcluster.dm_ask(p_proof text, p_kinds text[] default null)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
	wanted text[];
	made uuid;
begin
	if p_proof is null or length(p_proof) > 4096
		or p_proof !~ '^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$' then
		raise exception 'The proof isn''t a token.' using errcode = '22023';
	end if;
	if simcluster.dm_from() is null then
		raise exception 'No messages are being sent just now.' using errcode = '55000';
	end if;
	if (select count(*) from simcluster.dm_asks) >= 1000
		or (select count(*) from simcluster.dm_asks
			where created_at > now() - interval '1 minute') >= 120 then
		raise exception 'Too many people are asking just now. Try again later.' using errcode = '53400';
	end if;
	if p_kinds is not null then
		select coalesce(array_agg(distinct k order by k), '{}') into wanted
		from unnest(p_kinds) as k
		where k = any (simcluster.notice_kinds());
	end if;
	insert into simcluster.dm_asks (proof, kinds) values (p_proof, wanted) returning ticket into made;
	return made;
end;
$$;

-- ——— The consumer's, replaced ———

-- 006's, dropping what waits of a kind they no longer want.
create or replace function simcluster.dm_choose(p_did text, p_kinds text[])
returns jsonb
language plpgsql
volatile
set search_path = ''
as $$
declare
	kept simcluster.dm_people;
begin
	if cardinality(p_kinds) = 0 then
		delete from simcluster.dm_people where did = p_did;
		delete from simcluster.room_news where did = p_did and via = 'dm';
		return null;
	end if;
	insert into simcluster.dm_people as p (did, kinds) values (p_did, p_kinds)
	on conflict (did) do update set
		kinds = excluded.kinds,
		standing = case when p.standing = 'ok' then 'ok' else 'new' end,
		updated_at = now()
	returning * into kept;
	delete from simcluster.dm_queue as q
	where q.did = p_did and not case q.kind
		when 'rooms' then simcluster.notice_wanted(kept.kinds, q.item ->> 'why')
		when 'news' then case
			when q.item ? 'every' then coalesce(q.item ->> 'every' = simcluster.digest_every(kept.kinds), false)
			else exists (
				select 1 from jsonb_array_elements_text(q.item -> 'rooms') as r (room)
				where 'room:' || r.room = any (kept.kinds)
			)
		end
		else q.kind = any (kept.kinds)
	end;
	delete from simcluster.room_news as n
	where n.did = p_did and n.via = 'dm' and n.every <> 'hour'
		and n.every is distinct from simcluster.digest_every(kept.kinds);
	return jsonb_build_object('kinds', to_jsonb(kept.kinds), 'standing', kept.standing, 'convo', kept.convo);
end;
$$;

-- 006's, letting go of the rooms with something new as well.
create or replace function simcluster.dm_stands(
	p_did text,
	p_standing text,
	p_convo text default null,
	p_said_at timestamptz default null
)
returns void
language plpgsql
volatile
set search_path = ''
as $$
begin
	update simcluster.dm_people
	set standing = p_standing,
		convo = coalesce(p_convo, convo),
		said_at = coalesce(p_said_at, said_at),
		updated_at = now()
	where did = p_did;
	if p_standing <> 'ok' then
		delete from simcluster.dm_queue where did = p_did;
		delete from simcluster.room_news where did = p_did and via = 'dm';
	end if;
end;
$$;

-- 006's, with the rooms that have something new in the same message as
-- whatever else is waiting.
create or replace function simcluster.dm_take(p_limit integer default 20)
returns jsonb
language plpgsql
volatile
set search_path = ''
as $$
declare
	out jsonb;
begin
	delete from simcluster.dm_queue where created_at < now() - interval '6 hours';
	insert into simcluster.dm_queue (did, kind, item)
	select n.did, 'news', case n.every
		when 'hour' then jsonb_build_object('rooms', to_jsonb(n.rooms))
		else jsonb_build_object('every', n.every, 'rooms', to_jsonb(n.rooms), 'about', n.about)
	end
	from simcluster.room_news_take('dm') as n;
	with ready as (
		select p.did, p.convo, p.said_at from simcluster.dm_people as p
		where p.standing = 'ok'
			and exists (select 1 from simcluster.dm_queue as q where q.did = p.did and q.due_at <= now())
			and (
				p.sent_at is null
				or p.sent_at < now() - interval '10 minutes'
				or exists (select 1 from simcluster.dm_queue as q where q.did = p.did and q.item ->> 'why' = 'call')
			)
		order by p.sent_at nulls first
		limit p_limit
		for update of p skip locked
	),
	taken as (
		delete from simcluster.dm_queue as q using ready as r
		where q.did = r.did
		returning q.id, q.did, q.kind, q.item
	),
	marked as (
		update simcluster.dm_people as p set sent_at = now() from ready as r where p.did = r.did
	)
	select coalesce(jsonb_agg(jsonb_build_object(
		'did', r.did, 'convo', r.convo, 'said_at', r.said_at,
		'items', (select jsonb_agg(t.item || jsonb_build_object('kind', t.kind) order by t.id) from taken as t where t.did = r.did)
	)), '[]'::jsonb) into out
	from ready as r;
	return out;
end;
$$;

-- 006's, going by the finer kinds, and putting down which rooms have
-- something new for whoever asked for everything in them, or for a digest. A
-- browser says it is on the site (here) only for someone who did, and that is
-- all it does.
create or replace function simcluster.push_relay_claim(p_sender text, p_items jsonb)
returns jsonb
language plpgsql
volatile
set search_path = ''
as $$
declare
	claims jsonb;
	out jsonb;
	room_left integer;
begin
	perform simcluster.room_news_seen(p_sender);
	if not exists (select 1 from jsonb_array_elements(p_items) as i where i ->> 'why' is distinct from 'here') then
		return '[]'::jsonb;
	end if;
	-- They have just written in the rooms, so they have seen what was waiting for them.
	delete from simcluster.dm_queue where did = p_sender and kind = 'rooms';

	room_left := 120 - (
		select count(*) from simcluster.push_sent
		where key like 'relay:' || p_sender || '/%' and at > now() - interval '1 hour'
	);
	with items as (
		select distinct on (i ->> 'to')
			i ->> 'ref' as ref, i ->> 'to' as told, i ->> 'why' as why, i ->> 'room' as room,
			i ->> 'path' as path, ord
		from jsonb_array_elements(p_items) with ordinality as x (i, ord)
		where (i ->> 'ref') like p_sender || '/%'
			and (i ->> 'to') <> p_sender
		order by i ->> 'to', ord
	),
	wanted as (
		select it.* from items as it
		where (
			exists (
				select 1 from simcluster.push_subscriptions as s
				where s.did = it.told and simcluster.notice_wanted(s.kinds, it.why)
			)
			or exists (
				select 1 from simcluster.dm_people as d
				where d.did = it.told and simcluster.notice_wanted(d.kinds, it.why) and d.standing = 'ok'
			)
			-- Or counted, for their digest.
			or exists (
				select 1 from simcluster.push_subscriptions as s
				where s.did = it.told and simcluster.digest_every(s.kinds) is not null
			)
			or exists (
				select 1 from simcluster.dm_people as d
				where d.did = it.told and simcluster.digest_every(d.kinds) is not null and d.standing = 'ok'
			)
		)
		and not exists (
			select 1 from simcluster.graph_records as g
			where g.kind = 'block' and g.gone_at is null
				and ((g.actor = it.told and g.subject = p_sender) or (g.actor = p_sender and g.subject = it.told))
		)
		and (
			select count(*) from simcluster.push_sent as p
			where p.key like 'relay:' || p_sender || '/%:' || it.told and p.at > now() - interval '1 hour'
		) < 10
		order by ord
		limit greatest(room_left, 0)
	),
	claimed as (
		insert into simcluster.push_sent (key)
		select 'relay:' || w.ref || ':' || w.told from wanted as w
		on conflict (key) do nothing
		returning key
	)
	select coalesce(jsonb_agg(jsonb_build_object(
		'ref', w.ref, 'to', w.told, 'why', w.why, 'room', w.room, 'path', w.path
	) order by w.ord), '[]'::jsonb) into claims
	from wanted as w
	where 'relay:' || w.ref || ':' || w.told in (select key from claimed);

	-- Those to tell now: the rest only count towards a digest.
	select coalesce(jsonb_agg(c.item order by c.ord), '[]'::jsonb) into out
	from jsonb_array_elements(claims) with ordinality as c (item, ord)
	where exists (
			select 1 from simcluster.push_subscriptions as s
			where s.did = c.item ->> 'to' and simcluster.notice_wanted(s.kinds, c.item ->> 'why')
		)
		or exists (
			select 1 from simcluster.dm_people as d
			where d.did = c.item ->> 'to' and simcluster.notice_wanted(d.kinds, c.item ->> 'why') and d.standing = 'ok'
		);

	insert into simcluster.dm_queue (did, kind, item, due_at)
	select d.did, 'rooms', jsonb_build_object('why', o.why, 'room', o.room, 'path', o.path),
		case when o.why = 'call' then now() else now() + interval '1 minute' end
	from jsonb_to_recordset(out) as o ("to" text, why text, room text, path text)
	join simcluster.dm_people as d on d.did = o."to" and simcluster.notice_wanted(d.kinds, o.why) and d.standing = 'ok';

	-- Everyone else who asked for everything in the room, unless this has told them already.
	with fresh as (
		select distinct i ->> 'room' as room from jsonb_array_elements(p_items) as i
		where i ->> 'why' = 'news'
	),
	wanting as (
		select s.did, 'push' as via, f.room from fresh as f
		join simcluster.push_subscriptions as s on 'room:' || f.room = any (s.kinds)
		where s.did is not null
		union
		select d.did, 'dm', f.room from fresh as f
		join simcluster.dm_people as d on 'room:' || f.room = any (d.kinds) and d.standing = 'ok'
	)
	insert into simcluster.room_news as n (did, via, every, rooms, since)
	select w.did, w.via, 'hour', array_agg(w.room order by w.room), now() from wanting as w
	where w.did <> p_sender
		and not exists (select 1 from jsonb_array_elements(out) as o where o ->> 'to' = w.did)
		and not exists (
			select 1 from simcluster.graph_records as g
			where g.kind = 'block' and g.gone_at is null
				and ((g.actor = w.did and g.subject = p_sender) or (g.actor = p_sender and g.subject = w.did))
		)
	group by w.did, w.via
	on conflict (did, via, every) do update set
		rooms = (select array_agg(distinct r order by r) from unnest(n.rooms || excluded.rooms) as r),
		since = coalesce(n.since, excluded.since);

	-- And for digests: the room, unless they are told of everything in it anyway,
	-- and what is about them that they aren't told of now.
	with fresh as (
		select distinct i ->> 'room' as room from jsonb_array_elements(p_items) as i
		where i ->> 'why' = 'news'
	),
	having_one as (
		select s.did, 'push' as via, simcluster.digest_every(s.kinds) as every, s.kinds
		from simcluster.push_subscriptions as s
		where s.did is not null and s.did <> p_sender and simcluster.digest_every(s.kinds) is not null
		union all
		select d.did, 'dm', simcluster.digest_every(d.kinds), d.kinds from simcluster.dm_people as d
		where d.did <> p_sender and d.standing = 'ok' and simcluster.digest_every(d.kinds) is not null
	),
	missed as (
		select h.did, h.via, h.every, f.room, null as kind, null as ref from having_one as h
		join fresh as f on not 'room:' || f.room = any (h.kinds)
		where not exists (
			select 1 from simcluster.graph_records as g
			where g.kind = 'block' and g.gone_at is null
				and ((g.actor = h.did and g.subject = p_sender) or (g.actor = p_sender and g.subject = h.did))
		)
		union
		select h.did, h.via, h.every, null, simcluster.notice_about(c.why), c.ref from having_one as h
		join jsonb_to_recordset(claims) as c ("to" text, why text, ref text)
			on c."to" = h.did and not simcluster.notice_wanted(h.kinds, c.why)
	),
	counted as (
		select k.did, k.via, k.every, jsonb_object_agg(k.kind, k.times) as about from (
			select m.did, m.via, m.every, m.kind, count(*) as times from missed as m
			where m.kind is not null
			group by m.did, m.via, m.every, m.kind
		) as k
		group by k.did, k.via, k.every
	)
	insert into simcluster.room_news as n (did, via, every, rooms, about, since)
	select m.did, m.via, m.every, coalesce(array_agg(m.room order by m.room) filter (where m.room is not null), '{}'),
		coalesce((
			select c.about from counted as c where c.did = m.did and c.via = m.via and c.every = m.every
		), '{}'), now()
	from missed as m
	group by m.did, m.via, m.every
	on conflict (did, via, every) do update set
		rooms = array(select distinct r from unnest(n.rooms || excluded.rooms) as r order by r),
		about = coalesce((
			select jsonb_object_agg(k, coalesce((n.about ->> k)::integer, 0) + coalesce((excluded.about ->> k)::integer, 0))
			from (select jsonb_object_keys(n.about) union select jsonb_object_keys(excluded.about)) as both_have (k)
		), '{}'),
		since = coalesce(n.since, excluded.since);
	return out;
end;
$$;

-- ——— Access ———

-- A function that is replaced keeps who may call it, so these are the new ones.
alter table simcluster.room_news enable row level security;
revoke all on simcluster.room_news from anon, authenticated;
grant select, insert, update, delete on simcluster.room_news to service_role;

revoke all on function simcluster.notice_kinds() from public;
revoke all on function simcluster.notice_wanted(text[], text) from public;
revoke all on function simcluster.notice_about(text) from public;
revoke all on function simcluster.digest_every(text[]) from public;
revoke all on function simcluster.digest_time(text, timestamptz) from public;
revoke all on function simcluster.room_news_take(text, integer, timestamptz) from public;
revoke all on function simcluster.room_news_seen(text) from public;

grant execute on function simcluster.notice_kinds() to service_role;
grant execute on function simcluster.notice_wanted(text[], text) to service_role;
grant execute on function simcluster.notice_about(text) to service_role;
grant execute on function simcluster.digest_every(text[]) to service_role;
grant execute on function simcluster.digest_time(text, timestamptz) to service_role;
grant execute on function simcluster.room_news_take(text, integer, timestamptz) to service_role;
grant execute on function simcluster.room_news_seen(text) to service_role;

commit;
