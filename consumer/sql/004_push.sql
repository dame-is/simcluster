-- Push notifications: the devices that asked for them, and what has been
-- sent so nothing goes twice. docs/push.md says how it fits together.
--
-- Run once, after 001_simcluster.sql (and 002 where that applies), in the
-- SQL editor or with the Supabase MCP's apply_migration. It only adds: new
-- tables and functions, nothing in 001 or 003 changes. To start again, drop
-- the tables and functions it makes (the list is at the foot of docs/push.md).
--
-- Who can do what. A browser holds the public key, and with it can call
-- five functions: push_register, push_status, push_unregister and push_move,
-- and push_relay. The first four name one subscription by its endpoint, and
-- all but the first creation of one need its secret (auth) as well, which
-- only the browser and the consumer know. push_relay only adds a relay for
-- the consumer to check. None of them can read anything else, and the
-- tables can't be read with the public key at all: an endpoint and its keys
-- are what it takes to send to a device, so they stay with the service
-- role. The consumer, as the service role, reads and writes the rest.
--
-- A subscription can be tied to an account, for notifications about that
-- person. The browser hands in a proof (service auth signed by the person's
-- own server) and the consumer checks it and sets did. Until then did stays
-- as it was, and only what is sent to everyone reaches the device.

begin;

-- ——— Devices ———

create table simcluster.push_subscriptions (
	endpoint text primary key,
	p256dh text not null,
	auth text not null,
	kinds text[] not null default '{}',
	did text,
	proof text,
	refused text,
	created_at timestamptz not null default now(),
	updated_at timestamptz not null default now(),
	sent_at timestamptz,
	failures integer not null default 0,
	check (did is null or did ~ '^did:[a-z]+:[a-zA-Z0-9._:%-]+$'),
	check (kinds <@ array['rooms', 'announcements', 'bluesky']::text[])
);
comment on table simcluster.push_subscriptions is
	'Every device that asked for push notifications: where its push service takes them (endpoint), the keys they are encrypted to, and what it wants. Written by push_register() for the browser and by the consumer. Not readable with the public key.';
comment on column simcluster.push_subscriptions.endpoint is 'The address its push service gave the subscription. Only the push services in push_endpoint_ok() are taken.';
comment on column simcluster.push_subscriptions.p256dh is 'The browser''s public key for this subscription, base64url, as PushSubscription.toJSON() gives it.';
comment on column simcluster.push_subscriptions.auth is 'The subscription''s secret, base64url. Needed to encrypt to it, and to change or read back the row from a browser.';
comment on column simcluster.push_subscriptions.kinds is 'What it wants: rooms (mentions, calls to the chat and replies in the group''s rooms, from relays), announcements (for everyone), bluesky (replies, mentions, quotes and follows by the cluster''s accounts). rooms and bluesky reach only the person it is tied to.';
comment on column simcluster.push_subscriptions.did is 'The account it is tied to, set by the consumer once a proof has been checked. Null for a device tied to nobody, which is sent only announcements.';
comment on column simcluster.push_subscriptions.proof is 'A proof waiting for the consumer to check it: service auth from the person''s server. Cleared once checked.';
comment on column simcluster.push_subscriptions.refused is 'Why the last proof was refused, in the consumer''s words. Null once one is taken.';
comment on column simcluster.push_subscriptions.failures is 'Sends in a row that failed for a reason that might pass. At 20 the row is dropped; a push service saying the subscription is gone drops it at once.';

create index push_subscriptions_did on simcluster.push_subscriptions (did) where did is not null;
create index push_subscriptions_proof on simcluster.push_subscriptions (updated_at) where proof is not null;

create table simcluster.push_sent (
	key text primary key,
	at timestamptz not null default now()
);
comment on table simcluster.push_sent is
	'What has been sent, so nothing is sent twice: announcement:<its at:// address>, event:<events id>:<the DID told>, or relay:<the write''s repo/rkey>:<the DID told>. Claimed before sending, so a crash between the two loses a notification rather than doubling it. Kept 60 days for announcements and 2 days for the rest. Not public.';

-- What members' browsers have asked to be passed on from the rooms, until
-- the consumer takes it: a proof that it is them, and who to tell, why and
-- where. Never the words: the rooms are members-only, and the consumer
-- can't read them, so the writer's browser works out who a line, thread or
-- reply is about (src/lib/push/relay.ts) and hands over only that.
create table simcluster.push_relays (
	id bigint generated always as identity primary key,
	proof text not null,
	items jsonb not null,
	created_at timestamptz not null default now()
);
comment on table simcluster.push_relays is
	'Relays from the rooms waiting for the consumer: a proof (service auth from the writer''s server) and items [{ref, to, why, room, path}]. Taken, and so deleted, within seconds. Never holds what was written. Not public.';

create index push_relays_created on simcluster.push_relays (created_at);

create index push_sent_at on simcluster.push_sent (at);

-- ——— The browser's calls (anyone, with the public key) ———

-- Whether an endpoint is a push service the consumer sends to: Google's,
-- Mozilla's, Apple's or Microsoft's. Keep in step with PUSH_HOSTS in
-- src/lib/push/config.ts (consumer/lib/push/push.test.ts checks).
create function simcluster.push_endpoint_ok(p_endpoint text)
returns boolean
language sql
immutable
set search_path = ''
as $$
	select coalesce(
		length(p_endpoint) <= 1024
		and p_endpoint ~ '^https://(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)/',
		false
	);
$$;

-- A device as its browser may see it: what it wants and whom it is tied to.
create function simcluster.push_standing(s simcluster.push_subscriptions)
returns jsonb
language sql
stable
set search_path = ''
as $$
	select jsonb_build_object(
		'kinds', to_jsonb(s.kinds),
		'did', s.did,
		'checking', s.proof is not null,
		'refused', s.refused
	);
$$;

-- Keep a device, or change what it wants. A new one counts against two caps
-- (20,000 in all, 600 an hour), so the public key can't fill the table.
-- Changing one needs the secret it was kept with. p_proof asks for it to be
-- tied to an account, once the consumer has checked it; p_untie lets it go
-- from whoever it was tied to.
create function simcluster.push_register(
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
	where k in ('rooms', 'announcements', 'bluesky');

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

-- How the server has a device, for its own browser; null if it doesn't.
create function simcluster.push_status(p_endpoint text, p_auth text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
	select simcluster.push_standing(s)
	from simcluster.push_subscriptions as s
	where s.endpoint = p_endpoint and s.auth = p_auth;
$$;

-- Forget a device. True if there was one to forget.
create function simcluster.push_unregister(p_endpoint text, p_auth text)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
	delete from simcluster.push_subscriptions where endpoint = p_endpoint and auth = p_auth;
	return found;
end;
$$;

-- Put a new subscription in an old one's place, when a browser replaces one
-- on its own: the old one's secret shows it is the same device. Keeps what
-- it wants and whom it is tied to. False if the old one isn't kept, or the
-- new one already is.
create function simcluster.push_move(
	p_old_endpoint text,
	p_old_auth text,
	p_endpoint text,
	p_p256dh text,
	p_auth text
)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
	if not simcluster.push_endpoint_ok(p_endpoint)
		or coalesce(p_p256dh !~ '^[A-Za-z0-9_-]{80,100}={0,2}$', true)
		or coalesce(p_auth !~ '^[A-Za-z0-9_-]{16,44}={0,2}$', true) then
		return false;
	end if;
	update simcluster.push_subscriptions
	set endpoint = p_endpoint, p256dh = p_p256dh, auth = p_auth, failures = 0, updated_at = now()
	where endpoint = p_old_endpoint
		and auth = p_old_auth
		and not exists (select 1 from simcluster.push_subscriptions where endpoint = p_endpoint);
	return found;
end;
$$;

-- Pass on a write in the rooms to the people it is about. Checked for shape
-- here, and for whose it is by the consumer, which tells nobody until the
-- proof holds. Caps keep the public key from filling the table: 20 people a
-- write, 300 relays a minute, 5,000 waiting. It answers nothing either way,
-- so it can't be used to learn who has notifications on.
create function simcluster.push_relay(p_proof text, p_items jsonb)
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
		or jsonb_array_length(p_items) not between 1 and 20 then
		raise exception 'A relay names one to twenty people.' using errcode = '22023';
	end if;

	select jsonb_agg(jsonb_build_object(
		'ref', i ->> 'ref', 'to', i ->> 'to', 'why', i ->> 'why', 'room', i ->> 'room', 'path', i ->> 'path'
	)) into kept
	from jsonb_array_elements(p_items) as i
	where jsonb_typeof(i) = 'object'
		and (i ->> 'ref') ~ '^did:[a-z]+:[a-zA-Z0-9._:%-]+/[a-z0-9]{13}$'
		and length(i ->> 'ref') <= 300
		and (i ->> 'to') ~ '^did:[a-z]+:[a-zA-Z0-9._:%-]+$'
		and length(i ->> 'to') <= 300
		and (i ->> 'why') in ('call', 'mention', 'reply', 'thread-reply', 'comment')
		and (i ->> 'room') in ('chat', 'forum', 'polls')
		and (i ->> 'path') ~ '^/([^/\\]|$)'
		and (i ->> 'path') !~ '[[:cntrl:][:space:]]'
		and length(i ->> 'path') <= 300;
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

-- ——— The consumer's (service role) ———

-- What the consumer made of proofs: for each, the endpoint, the proof it
-- checked, and either the DID it proved or why it was refused. A proof
-- replaced while it was being checked is left for the next round.
create function simcluster.push_checked(p_results jsonb)
returns integer
language plpgsql
volatile
set search_path = ''
as $$
declare
	n integer;
begin
	update simcluster.push_subscriptions as s
	set did = coalesce(r.did, s.did),
		refused = case when r.did is null then coalesce(r.refused, 'The proof was refused.') end,
		proof = null,
		updated_at = now()
	from jsonb_to_recordset(p_results) as r (endpoint text, proof text, did text, refused text)
	where s.endpoint = r.endpoint and s.proof = r.proof;
	get diagnostics n = row_count;
	return n;
end;
$$;

-- How sends went: { endpoint, ok, gone } each. A push service that says a
-- subscription is gone (404, 410) has it dropped at once; one that fails
-- for another reason counts a failure, and 20 in a row drop it.
create function simcluster.push_results(p_results jsonb)
returns jsonb
language plpgsql
volatile
set search_path = ''
as $$
declare
	gone integer;
	failed integer;
begin
	delete from simcluster.push_subscriptions as s
	using jsonb_to_recordset(p_results) as r (endpoint text, ok boolean, gone boolean)
	where s.endpoint = r.endpoint and r.gone;
	get diagnostics gone = row_count;

	update simcluster.push_subscriptions as s
	set sent_at = case when r.ok then now() else s.sent_at end,
		failures = case when r.ok then 0 else s.failures + 1 end
	from jsonb_to_recordset(p_results) as r (endpoint text, ok boolean, gone boolean)
	where s.endpoint = r.endpoint and not coalesce(r.gone, false);

	delete from simcluster.push_subscriptions where failures >= 20;
	get diagnostics failed = row_count;
	return jsonb_build_object('gone', gone, 'dropped', failed);
end;
$$;

-- Claim keys before sending: returns those not claimed before, and claims
-- them. Old claims are let go at the same time.
create function simcluster.push_claim(p_keys text[])
returns text[]
language plpgsql
volatile
set search_path = ''
as $$
declare
	claimed text[];
begin
	delete from simcluster.push_sent
	where ((key like 'event:%' or key like 'relay:%') and at < now() - interval '2 days')
		or at < now() - interval '60 days';
	with fresh as (
		insert into simcluster.push_sent (key)
		select distinct k from unnest(p_keys) as k
		on conflict (key) do nothing
		returning key
	)
	select coalesce(array_agg(key), '{}') into claimed from fresh;
	return claimed;
end;
$$;

-- Replies, quotes, mentions and follows by the cluster's accounts, in the
-- last p_minutes, of anyone whose device wants them, that nobody has been
-- told about yet. One row per event and person told, claimed as it is
-- returned. Only what came in live: what a backfill or the daily read found,
-- and anything Jetstream replayed from longer ago, is history, not news.
-- Nothing between two accounts where either blocks the other, as far as
-- the cluster's graph knows (graph_records keeps blocks between tracked
-- accounts only, and mutes are never public).
create function simcluster.push_events(p_minutes integer default 15)
returns jsonb
language plpgsql
volatile
set search_path = ''
as $$
declare
	out jsonb;
begin
	with tied as (
		select distinct did from simcluster.push_subscriptions
		where did is not null and 'bluesky' = any (kinds)
	),
	found as (
		select e.id, e.at, e.actor, a.handle, e.kind, e.collection, e.rkey, e.subject, e.quoted,
			coalesce(e.mentions, '{}') as mentions
		from simcluster.events as e
		left join simcluster.accounts as a on a.did = e.actor
		where e.at > now() - make_interval(mins => p_minutes)
			and e.source = 'live'
			and e.op = 'create'
			and e.kind in ('post', 'reply', 'quote', 'follow')
	),
	pairs as (
		select f.*, t.did as told
		from found as f
		join tied as t
			on t.did <> f.actor
			and (t.did = f.subject or t.did = f.quoted or t.did = any (f.mentions))
		where not exists (
			select 1 from simcluster.graph_records as g
			where g.kind = 'block' and g.gone_at is null
				and ((g.actor = t.did and g.subject = f.actor) or (g.actor = f.actor and g.subject = t.did))
		)
	),
	claimed as (
		insert into simcluster.push_sent (key)
		select 'event:' || p.id || ':' || p.told from pairs as p
		on conflict (key) do nothing
		returning key
	)
	select coalesce(jsonb_agg(jsonb_build_object(
		'id', p.id, 'at', p.at, 'actor', p.actor, 'handle', p.handle, 'kind', p.kind,
		'collection', p.collection, 'rkey', p.rkey, 'subject', p.subject, 'quoted', p.quoted,
		'mentions', to_jsonb(p.mentions), 'told', p.told
	) order by p.id), '[]'::jsonb) into out
	from pairs as p
	where 'event:' || p.id || ':' || p.told in (select key from claimed);
	return out;
end;
$$;

-- Take the relays waiting, oldest first, up to p_limit: they are deleted as
-- they are taken, so each is handled once, and one taken by a consumer that
-- then stops is lost rather than sent twice.
create function simcluster.push_relays_take(p_limit integer default 100)
returns jsonb
language plpgsql
volatile
set search_path = ''
as $$
declare
	out jsonb;
begin
	with taken as (
		delete from simcluster.push_relays
		where id in (
			select id from simcluster.push_relays order by id limit p_limit for update skip locked
		)
		returning id, proof, items, created_at
	)
	select coalesce(jsonb_agg(jsonb_build_object(
		'id', id, 'proof', proof, 'items', items, 'at', created_at
	) order by id), '[]'::jsonb) into out
	from taken;
	return out;
end;
$$;

-- Of a relay's items, once the consumer has checked that p_sender sent it,
-- the ones to send, claimed as they are returned. Left out: the writer
-- themselves; a write that isn't theirs (ref names another repo); anyone
-- either of them blocks, as far as the cluster's graph knows; anyone with
-- no device tied to them that wants the rooms; anything passed on before;
-- and past ten a person from one writer in an hour, or 120 in all from one
-- writer in an hour.
create function simcluster.push_relay_claim(p_sender text, p_items jsonb)
returns jsonb
language plpgsql
volatile
set search_path = ''
as $$
declare
	out jsonb;
	room_left integer;
begin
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
		where exists (
			select 1 from simcluster.push_subscriptions as s
			where s.did = it.told and 'rooms' = any (s.kinds)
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
	return out;
end;
$$;

-- ——— Access ———

alter table simcluster.push_subscriptions enable row level security;
alter table simcluster.push_sent enable row level security;
alter table simcluster.push_relays enable row level security;

revoke all on simcluster.push_subscriptions, simcluster.push_sent, simcluster.push_relays
	from anon, authenticated;
grant select, insert, update, delete
	on simcluster.push_subscriptions, simcluster.push_sent, simcluster.push_relays
	to service_role;

revoke all on function simcluster.push_endpoint_ok(text) from public;
revoke all on function simcluster.push_standing(simcluster.push_subscriptions) from public;
revoke all on function simcluster.push_register(text, text, text, text[], text, boolean) from public;
revoke all on function simcluster.push_status(text, text) from public;
revoke all on function simcluster.push_unregister(text, text) from public;
revoke all on function simcluster.push_move(text, text, text, text, text) from public;
revoke all on function simcluster.push_checked(jsonb) from public;
revoke all on function simcluster.push_results(jsonb) from public;
revoke all on function simcluster.push_claim(text[]) from public;
revoke all on function simcluster.push_events(integer) from public;
revoke all on function simcluster.push_relay(text, jsonb) from public;
revoke all on function simcluster.push_relays_take(integer) from public;
revoke all on function simcluster.push_relay_claim(text, jsonb) from public;

grant execute on function simcluster.push_endpoint_ok(text) to service_role;
grant execute on function simcluster.push_standing(simcluster.push_subscriptions) to service_role;
grant execute on function simcluster.push_register(text, text, text, text[], text, boolean)
	to anon, authenticated, service_role;
grant execute on function simcluster.push_status(text, text) to anon, authenticated, service_role;
grant execute on function simcluster.push_unregister(text, text) to anon, authenticated, service_role;
grant execute on function simcluster.push_move(text, text, text, text, text)
	to anon, authenticated, service_role;
grant execute on function simcluster.push_checked(jsonb) to service_role;
grant execute on function simcluster.push_results(jsonb) to service_role;
grant execute on function simcluster.push_claim(text[]) to service_role;
grant execute on function simcluster.push_events(integer) to service_role;
grant execute on function simcluster.push_relay(text, jsonb) to anon, authenticated, service_role;
grant execute on function simcluster.push_relays_take(integer) to service_role;
grant execute on function simcluster.push_relay_claim(text, jsonb) to service_role;

commit;
