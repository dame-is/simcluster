-- Reports from members, for the group's admins and moderators to be told of:
-- one more kind, for a device and for Bluesky messages alike. docs/push.md,
-- "What a device can ask for" and "Reports", and docs/messages.md say how it
-- fits with the rest.
--
-- Run once, after 007_notice_kinds.sql, in the SQL editor or with the Supabase
-- MCP's apply_migration. It adds no table and no function: it replaces five of
-- 007's. What was chosen before it stays as it was, and the site and the
-- consumer from before it go on working with it in place.
--
--   reports        something has been reported in the group
--
-- `rooms`, which is everything about someone, doesn't take it in: it is about
-- the group, and nobody who isn't asked for it by name gets it.
--
-- Who the admins and moderators are is the group's to say, and nothing here
-- knows. The browser of whoever reports something names them, as a writer's
-- browser names whoever a line mentions, so anyone can choose the kind and only
-- they are ever sent it. What is put down for them is that something was
-- reported and in which room: not what, whose it was, or who reported it.

begin;

create or replace function simcluster.notice_kinds()
returns text[]
language sql
immutable
set search_path = ''
as $$
	select array[
		'rooms', 'mentions', 'replies', 'comments', 'reports', 'announcements',
		'room:chat', 'room:polls', 'room:icebreakers', 'room:whiteboard',
		'room:arcade', 'room:photos', 'room:rainshare',
		'digest:daily', 'digest:weekly'
	];
$$;

create or replace function simcluster.notice_about(p_why text)
returns text
language sql
immutable
set search_path = ''
as $$
	select case
		when p_why = 'report' then 'reports'
		when p_why in ('call', 'mention') then 'mentions'
		when p_why in ('reply', 'thread-reply', 'answer-reply') then 'replies'
		when p_why = 'comment' then 'comments'
	end;
$$;

-- `rooms` is everything about them, which a report isn't.
create or replace function simcluster.notice_wanted(p_kinds text[], p_why text)
returns boolean
language sql
immutable
set search_path = ''
as $$
	select coalesce(
		simcluster.notice_about(p_why) = any (p_kinds) or (p_why <> 'report' and 'rooms' = any (p_kinds)),
		false
	);
$$;

-- 007's, taking a report as well: from anywhere the site can report something,
-- and opening the back room.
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
				and (
					(
						(i ->> 'why') in ('call', 'mention', 'reply', 'thread-reply', 'comment', 'answer-reply')
						and (i ->> 'room') in ('chat', 'forum', 'polls', 'icebreakers')
					)
					or (
						(i ->> 'why') = 'report'
						and (i ->> 'room') in (
							'chat', 'polls', 'icebreakers', 'whiteboard', 'arcade',
							'photos', 'rainshare', 'redthat', 'forum', 'backroom'
						)
						and (i ->> 'path') = '/backroom'
					)
				)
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

-- 007's, with reports: told of whoever has blocked whom, left out of digests,
-- and still waiting for a moderator who writes something in the rooms meanwhile.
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
	-- A report is not among it: that is in the back room.
	delete from simcluster.dm_queue
	where did = p_sender and kind = 'rooms' and item ->> 'why' is distinct from 'report';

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
			-- Or counted, for their digest, which has no reports in it.
			or (it.why <> 'report' and exists (
				select 1 from simcluster.push_subscriptions as s
				where s.did = it.told and simcluster.digest_every(s.kinds) is not null
			))
			or (it.why <> 'report' and exists (
				select 1 from simcluster.dm_people as d
				where d.did = it.told and simcluster.digest_every(d.kinds) is not null and d.standing = 'ok'
			))
		)
		-- A report reaches a moderator whoever has blocked whom: it names neither of them.
		and (it.why = 'report' or not exists (
			select 1 from simcluster.graph_records as g
			where g.kind = 'block' and g.gone_at is null
				and ((g.actor = it.told and g.subject = p_sender) or (g.actor = p_sender and g.subject = it.told))
		))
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
			on c."to" = h.did and c.why <> 'report' and not simcluster.notice_wanted(h.kinds, c.why)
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

-- A function that is replaced keeps who may call it, so there is nothing to grant.

commit;
