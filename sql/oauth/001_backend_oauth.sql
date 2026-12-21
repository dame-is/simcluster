-- Signing in through the site's own server (docs/backend-oauth.md): the
-- grants, sign-ins under way, browser sessions, the refresh lock and the
-- rate limit. Written and read only by the site's server, with the service
-- role. Nothing here is readable with the site's public key, and nothing
-- here is needed for the site to run: without the server's settings, sign-in
-- stays with the browser client and these tables are never touched.
--
-- Its own schema, never `simcluster`, which anyone with the public key can
-- read (docs/consumer.md). Run once, as a whole, in the SQL editor or with
-- the Supabase MCP's apply_migration. Then add `simcluster_oauth` under
-- Settings, Data API, Exposed schemas, or the server can't see these tables
-- and every request answers 404. Exposing the schema is safe only because
-- of the revokes at the end.
--
-- It creates and does not alter, so it is safe to run again only before
-- anything is in it.

begin;

create schema if not exists simcluster_oauth;
comment on schema simcluster_oauth is
	'Sign-in through simcluster.net''s own server (docs/backend-oauth.md in dame-is/simcluster): sealed OAuth grants, sign-ins under way, browser sessions (hashes only), the refresh lock and rate limits. Service role only.';

-- New functions here are not callable by everyone unless granted below.
alter default privileges in schema simcluster_oauth revoke execute on functions from public;

-- ——— Grants ———

-- One row per account: their tokens, sealed with AES-256-GCM under a key that
-- lives with the site and not with the database. Beside them, unsealed, what
-- was granted and where, so the session check reads one row and refreshes
-- nothing.
create table simcluster_oauth.oauth_sessions (
	sub text primary key,
	session_data jsonb not null,
	granted_scope text,
	pds text,
	issuer text,
	created_at timestamptz not null default now(),
	updated_at timestamptz not null default now()
);

-- ——— Sign-ins under way ———

-- What a sign-in needs when it comes back, including the private key its
-- tokens will be bound to, so it is sealed too. The flow value that ties it
-- to one browser is inside the seal, so it can't be read or forged from here.
create table simcluster_oauth.oauth_state (
	key text primary key,
	state_data jsonb not null,
	created_at timestamptz not null default now(),
	expires_at timestamptz not null default now() + interval '10 minutes'
);
create index oauth_state_expires_idx on simcluster_oauth.oauth_state (expires_at);

-- ——— Browser sessions ———

-- What a browser holds is a random token in a cookie. Only its SHA-256 is
-- kept, so nothing here can be replayed.
create table simcluster_oauth.app_sessions (
	token_sha256 text primary key,
	user_did text not null,
	created_at timestamptz not null default now(),
	last_seen_at timestamptz not null default now(),
	expires_at timestamptz not null
);
create index app_sessions_did_idx on simcluster_oauth.app_sessions (user_did);
create index app_sessions_expires_idx on simcluster_oauth.app_sessions (expires_at);

-- ——— The refresh lock ———

create table simcluster_oauth.oauth_locks (
	key text primary key,
	holder text not null,
	acquired_at timestamptz not null default now(),
	expires_at timestamptz not null
);
create index oauth_locks_expires_idx on simcluster_oauth.oauth_locks (expires_at);

-- ——— Rate limits ———

-- Counted here, not in each server instance, where it would be no limit at all.
create table simcluster_oauth.rate_limits (
	bucket text not null,
	window_start timestamptz not null,
	hits integer not null default 1,
	primary key (bucket, window_start)
);
create index rate_limits_window_idx on simcluster_oauth.rate_limits (window_start);

-- ——— Functions ———

create function simcluster_oauth.touch_updated_at() returns trigger
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
begin
	new.updated_at = now();
	return new;
end
$$;

create trigger oauth_sessions_touch before update on simcluster_oauth.oauth_sessions
	for each row execute function simcluster_oauth.touch_updated_at();

-- Take the lock for `p_key`, if it is free or its holder's time is up. The
-- answer comes from the same statement that wrote the row (returning), so
-- two instances can't both read themselves as the holder.
create function simcluster_oauth.acquire_oauth_lock(p_key text, p_holder text, p_ttl_seconds int)
returns boolean
language sql
security invoker
set search_path = pg_catalog, simcluster_oauth, pg_temp
as $$
	with taken as (
		insert into simcluster_oauth.oauth_locks (key, holder, acquired_at, expires_at)
		values (p_key, p_holder, now(), now() + make_interval(secs => p_ttl_seconds))
		on conflict (key) do update
			set holder = excluded.holder,
				acquired_at = excluded.acquired_at,
				expires_at = excluded.expires_at
			where simcluster_oauth.oauth_locks.expires_at < now()
		returning holder
	)
	select exists (select 1 from taken where holder = p_holder);
$$;

create function simcluster_oauth.release_oauth_lock(p_key text, p_holder text)
returns void
language sql
security invoker
set search_path = pg_catalog, simcluster_oauth, pg_temp
as $$
	delete from simcluster_oauth.oauth_locks where key = p_key and holder = p_holder;
$$;

-- Count one more in this window, and answer the count.
create function simcluster_oauth.bump_rate_limit(p_bucket text, p_window_start timestamptz)
returns integer
language sql
security invoker
set search_path = pg_catalog, simcluster_oauth, pg_temp
as $$
	insert into simcluster_oauth.rate_limits (bucket, window_start, hits)
	values (p_bucket, p_window_start, 1)
	on conflict (bucket, window_start) do update
		set hits = simcluster_oauth.rate_limits.hits + 1
	returning hits;
$$;

-- ——— Who may do what ———

-- The site's server uses the service role, which bypasses row level
-- security, so what keeps everyone else out is the revokes: exposing a
-- schema to the Data API exposes it to the public key too. Row level
-- security is on, with no policies, as a second wall.
alter table simcluster_oauth.oauth_sessions enable row level security;
alter table simcluster_oauth.oauth_sessions force row level security;
alter table simcluster_oauth.oauth_state enable row level security;
alter table simcluster_oauth.oauth_state force row level security;
alter table simcluster_oauth.app_sessions enable row level security;
alter table simcluster_oauth.app_sessions force row level security;
alter table simcluster_oauth.oauth_locks enable row level security;
alter table simcluster_oauth.oauth_locks force row level security;
alter table simcluster_oauth.rate_limits enable row level security;
alter table simcluster_oauth.rate_limits force row level security;

revoke all on schema simcluster_oauth from public, anon, authenticated;
revoke all on all tables in schema simcluster_oauth from public, anon, authenticated;
revoke all on all functions in schema simcluster_oauth from public, anon, authenticated;
alter default privileges in schema simcluster_oauth revoke all on tables from public, anon, authenticated;

grant usage on schema simcluster_oauth to service_role;
grant all on all tables in schema simcluster_oauth to service_role;
grant execute on function
	simcluster_oauth.acquire_oauth_lock(text, text, int),
	simcluster_oauth.release_oauth_lock(text, text),
	simcluster_oauth.bump_rate_limit(text, timestamptz)
	to service_role;

commit;
