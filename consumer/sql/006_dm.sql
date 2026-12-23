-- Bluesky messages: who asked to be told by direct message, what is waiting
-- to be told, and the asks from browsers. docs/messages.md says how it fits
-- together.
--
-- Run once, after 004_push.sql, in the SQL editor or with the Supabase MCP's
-- apply_migration. It adds four tables and their functions, and replaces one
-- function of 004's, push_relay_claim, so that a write in the rooms also
-- reaches people who asked for messages. The foot of docs/messages.md has
-- what to drop to take it out.
--
-- Who can do what. A browser holds the public key, and with it can call
-- three functions. dm_from says which account the messages come from.
-- dm_ask hands in a proof (service auth signed by the person's own server)
-- with what they want, and gets a ticket. dm_answer gives what the consumer
-- made of it to whoever holds the ticket. Nothing says whether someone else
-- has messages on, and the tables can't be read with the public key at all.
-- The consumer, as the service role, does the rest.

begin;

-- ——— Tables ———

create table simcluster.dm_people (
	did text primary key,
	kinds text[] not null,
	standing text not null default 'new',
	convo text,
	said_at timestamptz,
	sent_at timestamptz,
	created_at timestamptz not null default now(),
	updated_at timestamptz not null default now(),
	check (did ~ '^did:[a-z]+:[a-zA-Z0-9._:%-]+$'),
	check (kinds <@ array['rooms', 'announcements']::text[] and cardinality(kinds) > 0),
	check (standing in ('new', 'ok', 'follow', 'off', 'blocked', 'gone', 'stopped'))
);
comment on table simcluster.dm_people is
	'Everyone who asked for Bluesky messages. A row is made once the consumer has checked a proof from them, and deleted when they turn messages off. Not readable with the public key.';
comment on column simcluster.dm_people.kinds is 'What they want: rooms (mentions, calls and replies in the group''s rooms) and announcements.';
comment on column simcluster.dm_people.standing is 'ok, or why nothing is sent: new (not messaged yet), follow (they take messages only from people they follow), off (they take none), blocked, gone (no such account), stopped (they replied STOP).';
comment on column simcluster.dm_people.convo is 'Their conversation with the sending account, by Bluesky''s id.';
comment on column simcluster.dm_people.said_at is 'When they last said STOP or START, or last chose on the site: an earlier word counts for nothing.';
comment on column simcluster.dm_people.sent_at is 'When news last went to them, so that it isn''t more than one message in ten minutes.';

create table simcluster.dm_queue (
	id bigint generated always as identity primary key,
	did text not null references simcluster.dm_people (did) on delete cascade,
	kind text not null check (kind in ('rooms', 'announcements')),
	item jsonb not null,
	due_at timestamptz not null default now(),
	created_at timestamptz not null default now()
);
comment on table simcluster.dm_queue is
	'News waiting to go to the people in dm_people: a write in the rooms ({why, room, path}, never the words or whose they are) or an announcement ({text, link}). Taken, and so deleted, as it is sent; let go after six hours. Not public.';
create index dm_queue_did on simcluster.dm_queue (did);

create table simcluster.dm_asks (
	ticket uuid primary key default gen_random_uuid(),
	proof text not null,
	kinds text[],
	answer jsonb,
	created_at timestamptz not null default now()
);
comment on table simcluster.dm_asks is
	'What browsers have asked, until the consumer has answered and ten minutes have passed: a proof of who is asking, and what they want (null only asks how things stand, an empty list turns messages off). Not public.';
create index dm_asks_created on simcluster.dm_asks (created_at);

create table simcluster.dm_sender (
	one boolean primary key default true check (one),
	handle text not null,
	at timestamptz not null default now()
);
comment on table simcluster.dm_sender is
	'The account the messages come from, written by the consumer while it can send them. Old means it can''t, and the site stops offering them.';

-- ——— The browser's calls (anyone, with the public key) ———

-- The handle messages come from, or null when none are being sent.
create function simcluster.dm_from()
returns text
language sql
stable
security definer
set search_path = ''
as $$
	select handle from simcluster.dm_sender where at > now() - interval '2 hours';
$$;

-- Ask for messages, change what they are about, or (with null) only ask how
-- things stand. The answer waits for the ticket's holder in dm_answer. Caps
-- keep the public key from filling the table: 120 asks a minute, 1,000 kept.
create function simcluster.dm_ask(p_proof text, p_kinds text[] default null)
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
		where k in ('rooms', 'announcements');
	end if;
	insert into simcluster.dm_asks (proof, kinds) values (p_proof, wanted) returning ticket into made;
	return made;
end;
$$;

-- What came of an ask: null until the consumer has answered it.
create function simcluster.dm_answer(p_ticket uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
	select answer from simcluster.dm_asks where ticket = p_ticket;
$$;

-- ——— The consumer's (service role) ———

-- Say which account the messages come from, while they can be sent.
create function simcluster.dm_sending(p_handle text)
returns void
language sql
volatile
set search_path = ''
as $$
	insert into simcluster.dm_sender as s (handle) values (p_handle)
	on conflict (one) do update set handle = excluded.handle, at = now();
$$;

-- Answer asks: { ticket, answer } each. Old ones are let go at the same time.
create function simcluster.dm_answered(p_answers jsonb)
returns void
language plpgsql
volatile
set search_path = ''
as $$
begin
	delete from simcluster.dm_asks where created_at < now() - interval '10 minutes';
	update simcluster.dm_asks as a
	set answer = r.answer
	from jsonb_to_recordset(p_answers) as r (ticket uuid, answer jsonb)
	where a.ticket = r.ticket;
end;
$$;

-- What someone chose, once their proof has been checked. None turns messages
-- off and forgets them, with whatever was waiting. Choosing again after STOP,
-- or after Bluesky wouldn't let a message through, has it tried afresh.
create function simcluster.dm_choose(p_did text, p_kinds text[])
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
		return null;
	end if;
	insert into simcluster.dm_people as p (did, kinds) values (p_did, p_kinds)
	on conflict (did) do update set
		kinds = excluded.kinds,
		standing = case when p.standing = 'ok' then 'ok' else 'new' end,
		updated_at = now()
	returning * into kept;
	delete from simcluster.dm_queue where did = p_did and kind <> all (kept.kinds);
	return jsonb_build_object('kinds', to_jsonb(kept.kinds), 'standing', kept.standing, 'convo', kept.convo);
end;
$$;

-- Where things stand with someone now. Nothing waits for anyone it can't be sent to.
create function simcluster.dm_stands(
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
	end if;
end;
$$;

-- An announcement, put down for everyone who wants them. How many that is.
create function simcluster.dm_announce(p_item jsonb)
returns integer
language plpgsql
volatile
set search_path = ''
as $$
declare
	n integer;
begin
	insert into simcluster.dm_queue (did, kind, item)
	select did, 'announcements', p_item from simcluster.dm_people
	where standing = 'ok' and 'announcements' = any (kinds);
	get diagnostics n = row_count;
	return n;
end;
$$;

-- Take what is ready to go, all of a person's news together: nobody is sent
-- more than one message in ten minutes, unless someone has called them to
-- the chat. Deleted as it is taken, so a consumer that stops just then loses
-- a message rather than sending it twice. What has waited six hours is no
-- longer news.
create function simcluster.dm_take(p_limit integer default 20)
returns jsonb
language plpgsql
volatile
set search_path = ''
as $$
declare
	out jsonb;
begin
	delete from simcluster.dm_queue where created_at < now() - interval '6 hours';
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

-- 004's, with two changes: people who asked for messages about the rooms
-- count as wanting them, with or without a device, and what is claimed for
-- them waits in dm_queue. A minute, so that several things said at once are
-- one message, and none if they are there and write back; a call goes at once.
create or replace function simcluster.push_relay_claim(p_sender text, p_items jsonb)
returns jsonb
language plpgsql
volatile
set search_path = ''
as $$
declare
	out jsonb;
	room_left integer;
begin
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
			and (i ->> 'to') is distinct from p_sender
		order by i ->> 'to', ord
	),
	wanted as (
		select it.* from items as it
		where (
			exists (
				select 1 from simcluster.push_subscriptions as s
				where s.did = it.told and 'rooms' = any (s.kinds)
			)
			or exists (
				select 1 from simcluster.dm_people as d
				where d.did = it.told and 'rooms' = any (d.kinds) and d.standing = 'ok'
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
	) order by w.ord), '[]'::jsonb) into out
	from wanted as w
	where 'relay:' || w.ref || ':' || w.told in (select key from claimed);

	insert into simcluster.dm_queue (did, kind, item, due_at)
	select d.did, 'rooms', jsonb_build_object('why', o.why, 'room', o.room, 'path', o.path),
		case when o.why = 'call' then now() else now() + interval '1 minute' end
	from jsonb_to_recordset(out) as o ("to" text, why text, room text, path text)
	join simcluster.dm_people as d on d.did = o."to" and 'rooms' = any (d.kinds) and d.standing = 'ok';
	return out;
end;
$$;

-- ——— Access ———

alter table simcluster.dm_people enable row level security;
alter table simcluster.dm_queue enable row level security;
alter table simcluster.dm_asks enable row level security;
alter table simcluster.dm_sender enable row level security;

revoke all on simcluster.dm_people, simcluster.dm_queue, simcluster.dm_asks, simcluster.dm_sender
	from anon, authenticated;
grant select, insert, update, delete
	on simcluster.dm_people, simcluster.dm_queue, simcluster.dm_asks, simcluster.dm_sender
	to service_role;

revoke all on function simcluster.dm_from() from public;
revoke all on function simcluster.dm_ask(text, text[]) from public;
revoke all on function simcluster.dm_answer(uuid) from public;
revoke all on function simcluster.dm_sending(text) from public;
revoke all on function simcluster.dm_answered(jsonb) from public;
revoke all on function simcluster.dm_choose(text, text[]) from public;
revoke all on function simcluster.dm_stands(text, text, text, timestamptz) from public;
revoke all on function simcluster.dm_announce(jsonb) from public;
revoke all on function simcluster.dm_take(integer) from public;
revoke all on function simcluster.push_relay_claim(text, jsonb) from public;

grant execute on function simcluster.dm_from() to anon, authenticated, service_role;
grant execute on function simcluster.dm_ask(text, text[]) to anon, authenticated, service_role;
grant execute on function simcluster.dm_answer(uuid) to anon, authenticated, service_role;
grant execute on function simcluster.dm_sending(text) to service_role;
grant execute on function simcluster.dm_answered(jsonb) to service_role;
grant execute on function simcluster.dm_choose(text, text[]) to service_role;
grant execute on function simcluster.dm_stands(text, text, text, timestamptz) to service_role;
grant execute on function simcluster.dm_announce(jsonb) to service_role;
grant execute on function simcluster.dm_take(integer) to service_role;
grant execute on function simcluster.push_relay_claim(text, jsonb) to service_role;

commit;
