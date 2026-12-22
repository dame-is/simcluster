-- Pokes: a member getting the attention of another who is around
-- (docs/atproto.md, "Pokes"; docs/push.md, "The rooms"). The poker's browser
-- relays one as it relays a mention, with the reason 'poke' and the room
-- 'floor', since a poke is in no room. push_relay() refused both until now,
-- so this replaces it with one that takes them, and only together.
--
-- Run once, after 004_push.sql, in the SQL editor or with the Supabase MCP's
-- apply_migration. Nothing else changes: push_relay_claim() already leaves
-- out anyone the poker blocks or who blocks them, and holds one writer to
-- ten an hour for one person, whatever the reason. create or replace keeps
-- the function's owner and grants. Until this has run, a poke still shows on
-- the site and in the bell; only its push is refused.

begin;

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
		and (i ->> 'why') in ('call', 'mention', 'reply', 'thread-reply', 'comment', 'poke')
		and (i ->> 'room') in ('chat', 'forum', 'polls', 'floor')
		and ((i ->> 'why') = 'poke') = ((i ->> 'room') = 'floor')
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

commit;
