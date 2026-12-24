/**
 * Where a page is, and what is one level up from it.
 *
 * The site has three levels: Home, the rooms (and the pages that are not
 * rooms), and whatever a room opens inside itself, such as a thread, a game or
 * an account's page. Settings has pages inside it too, one for each of its
 * areas (src/lib/settings/areas.ts). A room with rooms inside it (Landmarks)
 * adds a level. The site's tools (src/lib/ui/Header.svelte) and a room's
 * heading (src/lib/ui/RoomShell.svelte) read this for the way up.
 *
 * Home is the page with every room on it. In the code its canvas is called the
 * floor (src/lib/floor/), and someone on it is "on the floor".
 *
 * Pure, so it can be tested without a browser.
 */

import { promptOfDay } from '#lib/data/prompts.ts';
import { roomById, roomForPath, subroomForPath, type Room, type Subroom } from '#lib/rooms.ts';
import { AREAS, SETTINGS_PATH } from '#lib/settings/areas.ts';
import { SITE_NAME } from '#lib/site.ts';

export type Up = {
	href: '/' | Room['path'] | Subroom['path'] | typeof SETTINGS.path;
	label: string;
};

export type Place = {
	/** The room the page is in, or null on Home and on the pages that are not rooms. */
	room: Room | null;
	sub?: Subroom;
	/** What this place is called where the site says where you are. */
	name: string;
	/** One level up, or null on Home, which has nothing above it. */
	up: Up | null;
};

export const HOME_NAME = 'Home';

const HOME: Up = { href: '/', label: HOME_NAME };

/**
 * The page that says what the simcluster is. It is the first thing someone new
 * looks for, so the menus list it right under Home, ahead of the rooms.
 */
export const ABOUT = { path: '/about', name: 'About' } as const;

/**
 * The page for a person's own choices. The menus list it under About, ahead of
 * the rooms: after them it would be out of sight until the list was scrolled.
 */
export const SETTINGS = { path: SETTINGS_PATH, name: 'Settings' } as const;

/** The other pages off Home that are not rooms, which the site's menus list after the rooms. */
export const PAGES = [{ path: '/notifications', name: 'Notifications' }] as const;

/** Pages inside the pages that are not rooms, a level down: the areas of Settings. */
export const INNER = AREAS.map((area) => ({ path: area.path, name: area.name, in: SETTINGS }));

/**
 * Pages off Home that are not rooms and that the menus leave out. The group
 * page is reached from where membership comes up: the sign-in sheet, a shut
 * room, the arrival dialog. The back room is for the group's admins and
 * moderators, from the account menu.
 */
export const UNLISTED = [
	{ path: '/group', name: 'The group' },
	{ path: '/backroom', name: 'Back room' }
] as const;

/**
 * The page off Home that is not a room and that a path is on, the ones the
 * menus leave out included. Undefined anywhere else: a room, Home, or something
 * passed through on the way.
 */
export function pageFor(pathname: string): { path: string; name: string } | undefined {
	const first = pathname.split('/').filter(Boolean)[0];
	return [ABOUT, SETTINGS, ...PAGES, ...UNLISTED].find((p) => p.path === `/${first}`);
}

/**
 * What a place is called where there is little room for its name: a phone's
 * dock, beside the count of who is around (src/lib/ui/Header.svelte). A room
 * with a shorter name goes by it. A room inside a room keeps its own name,
 * and so does a page that is not a room.
 */
export const shortNameOf = (place: Place): string =>
	place.room && !place.sub ? (place.room.short ?? place.name) : place.name;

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
 * The query keys that open something inside the Tangled room, a level down
 * (src/lib/forge/where.ts).
 */
const FORGE_INSIDE = ['tree', 'blob', 'commits', 'issues', 'issue', 'new'];

/**
 * The place a page's address names. `today` is the id of today's icebreaker,
 * since asking for that one by name is not a level down. It comes from the
 * rooms, which know members' questions; without it, today's is worked out from
 * the site's own.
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

	// A room inside another is a level down from it, and its front is two parts of the address deep.
	const holder = room.parent ? roomById(room.parent) : undefined;
	const asked = query.get('q');
	const deeper =
		parts.length > (holder && pathname.startsWith(room.path) ? 2 : 1) ||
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
		up:
			deeper && front
				? { href: room.path, label: front }
				: holder
					? { href: holder.path, label: holder.name }
					: HOME
	};
}
