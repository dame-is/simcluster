/**
 * Where a page is, and what is one level up from it.
 *
 * The site has three levels: the floor, the rooms (and the two pages that
 * are not rooms, the group and About), and whatever a room opens inside
 * itself: a thread, a post, a game, an account's page, an earlier question.
 * A room with rooms inside it (Landmarks) adds a level: its rooms are under
 * it, and what they open is under them. The site's bar
 * (src/lib/ui/Header.svelte) reads this to name where the visitor is and to
 * give them one button that always goes up exactly one level.
 *
 * Pure, so it can be tested without a browser.
 */

import { promptOfDay } from '#lib/data/prompts.ts';
import { roomForPath, subroomForPath, type Room, type Subroom } from '#lib/rooms.ts';

export type Up = { href: '/' | Room['path'] | Subroom['path']; label: string };

export type Place = {
	/** The room the page is in, or null on the floor and on the pages that are not rooms. */
	room: Room | null;
	/** The room inside that room the page is in, if it is in one. */
	sub?: Subroom;
	/** What this place is called in the bar. */
	name: string;
	/** One level up, or null on the floor, which has nothing above it. */
	up: Up | null;
};

export const FLOOR_NAME = 'The floor';

const FLOOR: Up = { href: '/', label: FLOOR_NAME };

/** The pages off the floor that are not rooms. */
export const PAGES = [
	{ path: '/group', name: 'The group' },
	{ path: '/about', name: 'About' }
] as const;

/** What each room calls its own front page, when something inside it is open. */
const INSIDE: Partial<Record<Room['id'], string>> = {
	feed: 'The feed',
	forum: 'All threads',
	polls: 'All polls',
	arcade: 'All games',
	directory: 'Everyone',
	icebreakers: 'Today’s question'
};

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
	if (!parts.length) return { room: null, name: FLOOR_NAME, up: null };

	const room = roomForPath(pathname);
	if (!room) {
		const page = PAGES.find((p) => p.path === `/${parts[0]}`);
		return { room: null, name: page?.name ?? 'simcluster', up: FLOOR };
	}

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
		(room.id === 'feed' && query.has('post')) ||
		(room.id === 'polls' && query.has('poll')) ||
		(room.id === 'icebreakers' && !!asked && asked !== today);
	const front = INSIDE[room.id];
	return {
		room,
		name: room.name,
		up: deeper && front ? { href: room.path, label: front } : FLOOR
	};
}
