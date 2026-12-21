-- Clearing out what has run out, every 15 minutes, with pg_cron (which the
-- project has). Run once, after 001_backend_oauth.sql. To stop it:
-- select cron.unschedule('simcluster-oauth-sweep');

select cron.schedule('simcluster-oauth-sweep', '*/15 * * * *', $sweep$
	delete from simcluster_oauth.oauth_state where expires_at < now();
	delete from simcluster_oauth.app_sessions where expires_at < now();
	delete from simcluster_oauth.oauth_locks where expires_at < now() - interval '5 minutes';
	delete from simcluster_oauth.rate_limits where window_start < now() - interval '1 day';
	-- A grant no one has used in three months holds a live refresh token for
	-- someone who stopped coming. Letting it go costs them one sign-in if they
	-- come back. (Using the site refreshes the tokens, which updates the row.)
	delete from simcluster_oauth.oauth_sessions where updated_at < now() - interval '90 days';
$sweep$);
