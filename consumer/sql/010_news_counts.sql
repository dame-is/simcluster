-- How much is new in a room, and what: "6 new messages in the chat" in place of
-- "New in the chat", for whoever asked for everything in it and in a digest.
-- docs/push.md, "Everything in a room", and docs/messages.md say how it fits
-- with the rest.
--
-- Run once, after 009_seen_there.sql, in the SQL editor or with the Supabase
-- MCP's apply_migration. It adds two functions and no table, and replaces four
-- functions of 007's, 008's and 009's. The site and the consumer from before it
-- go on working with it in place, and those from after it without it.
--
-- The writer's browser says what sort of thing was written, with the room: a
-- poll or a comment on one, say, and for a line in the chat the channel it is
-- in. What is put down is a number for each, beside the rooms in room_news. It
-- is still not who wrote, or what.

begin;

-- What can be new, as it is counted: a room and what is new in it, or the chat
-- and the channel. The site's list is NEWS_THINGS in src/lib/push/config.ts,
-- and CHANNELS in src/lib/talk/channels.ts.
create function simcluster.news_whats()
returns text[]
language sql
immutable
set search_path = ''
as $$
	select array[
		'chat:chat', 'chat:feed', 'chat:listening', 'chat:redthat', 'chat:map',
		'chat:arcade', 'chat:icebreakers', 'chat:polls', 'chat:directory', 'chat:whiteboard',
		'chat:rainshare', 'chat:forge', 'chat:landmarks', 'chat:photos',
		'polls:poll', 'polls:comment', 'icebreakers:answer', 'icebreakers:reply',
		'whiteboard:drawing', 'whiteboard:note', 'arcade:score', 'photos:album', 'rainshare:ask'
	];
$$;

-- Two sets of counts as one.
create function simcluster.counts_added(p_a jsonb, p_b jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
	select coalesce(jsonb_object_agg(k, coalesce((p_a ->> k)::integer, 0) + coalesce((p_b ->> k)::integer, 0)), '{}')
	from (select jsonb_object_keys(p_a) union select jsonb_object_keys(p_b)) as both_have (k);
$$;

comment on table simcluster.room_news is
	'For each person who asked for everything in a room (hour) or for a digest (day, week), on a device (push) or by Bluesky message (dm): the rooms with something new since they were last on the site or last told, and how much. Not who wrote there, or what. Not public.';
comment on column simcluster.room_news.about is
	'How many of each thing are new in those rooms, by news_whats(). For a digest, also how many mentions, replies and comments they had in that time, of the kinds they aren''t told of as they happen.';
comment on table simcluster.dm_queue is
	'News waiting to go to the people in dm_people: something about them in the rooms ({why, room, path}, never the words or whose they are), an announcement ({text, link}), rooms with something new ({rooms, about}), or a digest ({every, rooms, about}). Taken, and so deleted, as it is sent; let go after six hours. Not public.';

-- 008's, keeping what is new in the room. A page from a later version of the
-- site may name a thing that isn't in the list: then it is only the room.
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
			|| case when (i ->> 'room') || ':' || (i ->> 'what') = any (simcluster.news_whats())
				then jsonb_build_object('what', i ->> 'what') else '{}' end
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

-- 009's, counting what is new in each room.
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
	-- They have just written in a room, so they have seen what was waiting for them there.
	-- A report is not among it: that is in the back room.
	delete from simcluster.dm_queue
	where did = p_sender and kind = 'rooms' and item ->> 'why' is distinct from 'report'
		and item ->> 'room' in (
			select i ->> 'room' from jsonb_array_elements(p_items) as i
			where i ->> 'why' is distinct from 'report'
		);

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
		select distinct i ->> 'room' as room, (i ->> 'room') || ':' || (i ->> 'what') as what
		from jsonb_array_elements(p_items) as i
		where i ->> 'why' = 'news'
	),
	wanting as (
		select s.did, 'push' as via, f.room, f.what from fresh as f
		join simcluster.push_subscriptions as s on 'room:' || f.room = any (s.kinds)
		where s.did is not null
		union
		select d.did, 'dm', f.room, f.what from fresh as f
		join simcluster.dm_people as d on 'room:' || f.room = any (d.kinds) and d.standing = 'ok'
	)
	insert into simcluster.room_news as n (did, via, every, rooms, about, since)
	select w.did, w.via, 'hour', array_agg(distinct w.room order by w.room),
		coalesce(jsonb_object_agg(w.what, 1) filter (where w.what is not null), '{}'), now()
	from wanting as w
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
		about = simcluster.counts_added(n.about, excluded.about),
		since = coalesce(n.since, excluded.since);

	-- And for digests: the room, unless they are told of everything in it anyway,
	-- and what is about them that they aren't told of now.
	with fresh as (
		select distinct i ->> 'room' as room, (i ->> 'room') || ':' || (i ->> 'what') as what
		from jsonb_array_elements(p_items) as i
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
		select h.did, h.via, h.every, f.room, f.what as kind, null as ref from having_one as h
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
	select m.did, m.via, m.every, coalesce(array_agg(distinct m.room order by m.room) filter (where m.room is not null), '{}'),
		coalesce((
			select c.about from counted as c where c.did = m.did and c.via = m.via and c.every = m.every
		), '{}'), now()
	from missed as m
	group by m.did, m.via, m.every
	on conflict (did, via, every) do update set
		rooms = array(select distinct r from unnest(n.rooms || excluded.rooms) as r order by r),
		about = simcluster.counts_added(n.about, excluded.about),
		since = coalesce(n.since, excluded.since);
	return out;
end;
$$;

-- 007's, with the counts of the rooms they still want.
create or replace function simcluster.room_news_take(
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
	),
	-- What is counted of a room they no longer want goes with it.
	said as (
		select s.did, s.every, s.rooms, case when s.every <> 'hour' then s.about else coalesce((
			select jsonb_object_agg(c.key, c.value) from jsonb_each(s.about) as c
			where split_part(c.key, ':', 1) = any (s.rooms)
		), '{}') end as about
		from still as s
	)
	select s.did, s.every, s.rooms, s.about from said as s
	where cardinality(s.rooms) > 0 or s.about <> '{}';
end;
$$;

-- 007's, with those counts.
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
			|| case when n.about <> '{}' then jsonb_build_object('about', n.about) else '{}' end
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

-- ——— Access ———

-- A function that is replaced keeps who may call it, so these are the new ones.
revoke all on function simcluster.news_whats() from public;
revoke all on function simcluster.counts_added(jsonb, jsonb) from public;

grant execute on function simcluster.news_whats() to service_role;
grant execute on function simcluster.counts_added(jsonb, jsonb) to service_role;

commit;
