/**
 * Where a page is, and what is one level up from it.
 *
 * The site has three levels: Home, the rooms (and the pages that are not
 * rooms: the group, About, Notifications and Settings), and whatever a room opens inside
 * itself: a thread, a post, a game, an account's page, an earlier question,
 * an ask. Settings has pages inside it too, one for each of its areas
 * (src/lib/settings/areas.ts).
 * A room with rooms inside it (Landmarks) adds a level: its rooms are under
 * it, and what they open is under them. The site's tools
 * (src/lib/ui/Header.svelte) read this to name where the visitor is and to
 * give them one button that always goes up exactly one level, and so does
 * a room's heading (src/lib/ui/RoomShell.svelte), which leads up too.
 *
 * Home is the page with every room on it. In the code its canvas is called
 * the floor (src/lib/floor/), and someone on it is "on the floor".
 *
 * Pure, so it can be tested without a browser.
 */

import { promptOfDay } from '#lib/data/prompts.ts';
import { roomForPath, subroomForPath, type Room, type Subroom } from '#lib/rooms.ts';
import { AREAS, SETTINGS_PATH } from '#lib/settings/areas.ts';
import { SITE_NAME } from '#lib/site.ts';

export type Up = {
	href: '/' | Room['path'] | Subroom['path'] | typeof SETTINGS.path;
	label: string;
};

export type Place = {
	/** The room the page is in, or null on Home and on the pages that are not rooms. */
	room: Room | null;
	/** The room inside that room the page is in, if it is in one. */
	sub?: Subroom;
	/** What this place is called where the site says where you are. */
	name: string;
	/** One level up, or null on Home, which has nothing above it. */
	up: Up | null;
};

/** What the page with every room on it is called. */
export const HOME_NAME = 'Home';

const HOME: Up = { href: '/', label: HOME_NAME };

/**
 * The page that says what the simcluster is. It is the first thing someone
 * new looks for, so the menus list it right under Home, ahead of the rooms,
 * and the site's tools have a button for it (the ⓘ).
 */
export const ABOUT = { path: '/about', name: 'About' } as const;

/**
 * The page for a person's own choices. The menus list it under About, ahead
 * of the rooms as well: after them it was the last thing in a long list,
 * out of sight until the list was scrolled to its end.
 */
export const SETTINGS = { path: SETTINGS_PATH, name: 'Settings' } as const;

/** The other pages off Home that are not rooms, as the site's menus list them, after the rooms. */
export const PAGES = [{ path: '/notifications', name: 'Notifications' }] as const;

/**
 * Pages inside the pages that are not rooms: each is a level down from the
 * one it is in. They are the areas of Settings.
 */
export const INNER = AREAS.map((area) => ({ path: area.path, name: area.name, in: SETTINGS }));

/**
 * Pages off Home that are not rooms and that the menus leave out. The group
 * page is reached from where membership comes up: the sign-in sheet, a shut
 * room, the arrival dialog. The back room is for the group's admins and
 * moderators, from the account menu, which offers it only to them.
 */
export const UNLISTED = [
	{ path: '/group', name: 'The group' },
	{ path: '/backroom', name: 'Back room' }
] as const;

/**
 * The page off Home that is not a room and that a path is on: About,
 * Settings, another listed page, or one the menus leave out. Undefined
 * anywhere else, which is a room, Home, or something passed through on the
 * way (the page that signing in comes back to).
 */
export function pageFor(pathname: string): { path: string; name: string } | undefined {
	const first = pathname.split('/').filter(Boolean)[0];
	return [ABOUT, SETTINGS, ...PAGES, ...UNLISTED].find((p) => p.path === `/${first}`);
}

/** What each room calls its own front page, when something inside it is open. */
const INSIDE: Partial<Record<Room['id'], string>> = {
	feed: 'The feed',
	forum: 'All threads',
	redthat: 'Every post',
	polls: 'All polls',
	arcade: 'All games',
	directory: 'Everyone',
	icebreakers: 'Today’s question',
	map: 'The map',
	rainshare: 'Everything asked',
	forge: 'The code',
	photos: 'Every album'
};

/**
 * What the Tangled room opens inside itself, a level down from its front: a folder,
 * a file, every change, every issue, one issue, and the form for a new one
 * (src/lib/forge/where.ts).
 */
const FORGE_INSIDE = ['tree', 'blob', 'commits', 'issues', 'issue', 'new'];

/**
 * The place a page's address names. `today` is the id of today's
 * icebreaker, since asking for that one by name is not a level down. It
 * comes from the rooms, which know members' questions; without it, today's
 * is worked out from `now` and the site's own questions.
 */
export function placeFor(
	pathname: string,
	search = '',
	now = Date.now(),
	today = promptOfDay(now).id
): Place {
	const parts = pathname.split('/').filter(Boolean);
	if (!parts.length) return { room: null, name: HOME_NAME, up: null };

	const room = roomForPath(pathname);
	const inner = INNER.find((p) => p.path === `/${parts.join('/')}`);
	if (inner) {
		return { room: null, name: inner.name, up: { href: inner.in.path, label: inner.in.name } };
	}
	if (!room) return { room: null, name: pageFor(pathname)?.name ?? SITE_NAME, up: HOME };

	const query = new URLSearchParams(search);
	const sub = subroomForPath(pathname);
	if (sub) {
		const deeper = parts.length > 2 || sub.inside.some((key) => query.has(key));
		return {
			room,
			sub,
			name: sub.name,
			up: deeper ? { href: sub.path, label: sub.front } : { href: room.path, label: room.name }
		};
	}

	const asked = query.get('q');
	const deeper =
		parts.length > 1 ||
		(room.id === 'forum' && query.has('thread')) ||
		(room.id === 'redthat' && query.has('post')) ||
		(room.id === 'feed' && query.has('post')) ||
		(room.id === 'polls' && query.has('poll')) ||
		(room.id === 'rainshare' && query.has('ask')) ||
		(room.id === 'photos' && query.has('album')) ||
		(room.id === 'forge' && FORGE_INSIDE.some((key) => query.has(key))) ||
		(room.id === 'icebreakers' && !!asked && asked !== today);
	const front = INSIDE[room.id];
	return {
		room,
		name: room.name,
		up: deeper && front ? { href: room.path, label: front } : HOME
	};
}
