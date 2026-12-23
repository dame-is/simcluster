-- For a schema made from 001_simcluster.sql before 23 December 2026. 001 now
-- has the same change, so a schema made since doesn't need this; running it
-- there changes nothing.
--
-- The pulse's fresh looked only at the consumer's heartbeat. On 22 December
-- 2026 the stream stopped while the consumer went on running, and the site
-- said 0 members were active without calling the number stale. The next day
-- two of the four lanes came back and two didn't, and it said about half the
-- number there were. So fresh now needs two more things:
--
--   a record from the stream, from anyone, in the last five minutes. Records
--   the daily read finds don't count: they come from accounts' own servers;
--   every lane caught up to within an hour (status.seen_us).
--
-- Over nearly four days before that, the longest the whole cluster went
-- without a record was 2 minutes 35 seconds, and one lane 48 minutes.
--
-- Only this one function changes, and it only reads. create or replace keeps
-- its owner and grants.

begin;

create or replace function simcluster.pulse(p_minutes integer default 30, p_sample integer default 12)
returns jsonb
language sql
set search_path = ''
as $$
	with w as (
		select least(greatest(coalesce(p_minutes, 30), 1), 1440) as minutes,
			least(greatest(coalesce(p_sample, 12), 0), 50) as sample
	),
	recent as (
		select e.actor, max(e.at) as last_at
		from simcluster.events e, w
		where e.at > now() - make_interval(mins => w.minutes)
		group by e.actor
	),
	active as (
		select a.did, a.handle, a.label, a.community, a.subgroup, r.last_at
		from recent r
		join simcluster.accounts a on a.did = r.actor
		where a.member
	)
	select jsonb_build_object(
		'at', now(),
		'minutes', (select minutes from w),
		'active', (select count(*) from active),
		'members', (select count(*) from simcluster.accounts where member),
		'fresh', coalesce((
				select s.heartbeat_at > now() - interval '3 minutes'
					and to_timestamp(s.seen_us / 1000000.0) > now() - interval '1 hour'
				from simcluster.status s
			), false)
			and exists (
				select 1 from simcluster.events e
				where e.source = 'live' and e.at > now() - interval '5 minutes'
			),
		'communities', coalesce(
			(select jsonb_object_agg(c, n) from (
				select coalesce(community, '?') as c, count(*) as n from active group by 1
			) g),
			'{}'::jsonb
		),
		'sample', coalesce(
			(select jsonb_agg(jsonb_build_object(
				'did', x.did, 'handle', x.handle, 'community', x.community, 'subgroup', x.subgroup
			))
			from (select * from active order by random() limit (select sample from w)) x),
			'[]'::jsonb
		)
	);
$$;

commit;
