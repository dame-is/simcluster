-- Pairwise, the room added on 24 December 2026, in the two lists the database
-- keeps of the site's rooms: where a visit can be to (docs/usage.md), and what
-- can be new, for the lines in the room's chat (docs/push.md).
--
-- Run it after 013_site_usage.sql, in the SQL editor or with the Supabase
-- MCP's apply_migration. It replaces two functions with the same ones and a
-- room more, so it can be run again. Until it is run, visits to the room are
-- passed over, what is new in its chat isn't counted, and nothing else
-- changes. A function keeps who may call it when it is replaced, so nothing
-- is granted here.

begin;

-- What a visit can be to. The site's rooms are ROOMS and CLOSED_ROOMS in
-- src/lib/rooms.ts, and src/lib/usage/usage.test.ts checks that they are all here.
create or replace function simcluster.site_places()
returns text[]
language sql
immutable
set search_path = ''
as $$
	select array[
		'site', 'home', 'elsewhere',
		'chat', 'feed', 'listening', 'redthat', 'map', 'arcade', 'icebreakers', 'polls',
		'directory', 'whiteboard', 'rainshare', 'forge', 'landmarks', 'photos', 'pairwise', 'forum'
	];
$$;

-- What can be new, by room and thing: a line in the chat by its channel.
-- NEWS_THINGS in consumer/lib/push/names.ts, and push.test.ts there checks this.
create or replace function simcluster.news_whats()
returns text[]
language sql
immutable
set search_path = ''
as $$
	select array[
		'chat:chat', 'chat:feed', 'chat:listening', 'chat:redthat', 'chat:map',
		'chat:arcade', 'chat:icebreakers', 'chat:polls', 'chat:directory', 'chat:whiteboard',
		'chat:rainshare', 'chat:forge', 'chat:landmarks', 'chat:photos', 'chat:pairwise',
		'polls:poll', 'polls:comment', 'icebreakers:answer', 'icebreakers:reply',
		'whiteboard:drawing', 'whiteboard:note', 'arcade:score', 'photos:album', 'rainshare:ask'
	];
$$;

commit;
