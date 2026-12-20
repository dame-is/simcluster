-- The roles Supabase has, for a local Postgres only (test.sql). Never run
-- this on Supabase: they exist there already.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create role authenticator login password 'authenticator' noinherit;
grant anon, authenticated, service_role to authenticator;
