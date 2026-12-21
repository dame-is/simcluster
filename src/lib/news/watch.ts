/**
 * How much each room says when it has something new in it for a member
 * (./news.ts), as they choose on the settings page for the rooms
 * (src/routes/settings/rooms):
 *
 *   watch  its tile on Home says how many new things it holds, and so do
 *           its card and the map of the rooms; and while its tile is off the
 *           screen, a pull at the edge of Home points the way to it
 *           (src/lib/floor/Pulls.svelte). Every room is watched until the
 *           member chooses otherwise.
 *   count   the count, without the pull.
 *   mute    nothing: the room says nothing is new in it. It is still marked
 *           looked at while it is open (./looked.svelte.ts), so unmuting it
 *           counts from when it was last looked in.
 *
 * And, over all the rooms, whether Home draws its pulls at all.
 *
 * It is kept in the browser for each account, and in the person's account
 * with their other settings (`roomNews` in net.simcluster.preferences,
 * src/lib/settings), so every device they sign in on agrees. It is a choice,
 * not progress, so whichever was made last wins. Only what differs from the
 * site's default is written: a room left out is watched, and pulls left
 * out are on.
 *
 * Pure, so it can be tested without a browser.
 */

import { ROOMS, type Room, type RoomId } from '#lib/rooms.ts';
import type { News } from './news.ts';

export type NewsMode = 'watch' | 'count' | 'mute';

export const NEWS_MODES: readonly { id: NewsMode; name: string }[] = [
	{ id: 'watch', name: 'Watch' },
	{ id: 'count', name: 'Count only' },
	{ id: 'mute', name: 'Mute' }
];

/** What counts as new in each room that can have something new, in a few words (./news.ts has the whole of it). */
export const NEW_IN: Partial<Record<RoomId, string>> = {
	chat: 'Lines in any room’s chat',
	forum: 'Threads and replies',
	polls: 'Polls, and comments on them',
	lab: 'Projects',
	arcade: 'Scores',
	icebreakers: 'Answers, replies to them, and each day’s question',
	whiteboard: 'Drawings, and notes put up, moved or changed',
	rainshare: 'Asks, once the board has been opened that visit',
	photos: 'Albums, once the photos have been opened that visit'
};

/**
 * The choices, as the record keeps them. `rooms` names only the rooms that
 * are not watched, one entry each, in order of name. A room this copy of
 * the site does not know (one a newer copy added) is kept as it is, so
 * writing from here never takes away a choice made there.
 */
export type RoomNews = {
	pulls?: false;
	rooms: { room: string; mode: Exclude<NewsMode, 'watch'> }[];
};

/** Nothing chosen: every room watched, and the pulls on. */
export const WATCH_ALL: RoomNews = { rooms: [] };

/** How many rooms a record may name, which is more than there will ever be. */
const MOST_ROOMS = 64;

const isMode = (v: unknown): v is NewsMode => NEWS_MODES.some((mode) => mode.id === v);
const isRoomName = (v: unknown): v is string =>
	typeof v === 'string' && /^[a-z0-9-]{1,64}$/.test(v);

/** One entry for each room that is not watched, the first where one is named twice, in order of name. */
function tidy(entries: Iterable<{ room: string; mode: NewsMode }>): RoomNews['rooms'] {
	const first = new Map<string, NewsMode>();
	for (const { room, mode } of entries) if (!first.has(room)) first.set(room, mode);
	return [...first]
		.filter((entry): entry is [string, Exclude<NewsMode, 'watch'>] => entry[1] !== 'watch')
		.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
		.slice(0, MOST_ROOMS)
		.map(([room, mode]) => ({ room, mode }));
}

/**
 * What a record holds, checked: undefined when it is not choices at all.
 * An entry whose room is not a room's name, or whose mode this copy does
 * not know, reads as not chosen. The record is the person's own, but
 * another app with access to their settings space could have written it.
 */
export function roomNewsOf(value: unknown): RoomNews | undefined {
	if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
	const v = value as { pulls?: unknown; rooms?: unknown };
	const rooms = tidy(
		(Array.isArray(v.rooms) ? v.rooms.slice(0, MOST_ROOMS * 2) : []).filter(
			(entry): entry is { room: string; mode: NewsMode } =>
				!!entry && typeof entry === 'object' && isRoomName(entry.room) && isMode(entry.mode)
		)
	);
	return v.pulls === false ? { pulls: false, rooms } : { rooms };
}

/** What this browser keeps for an account, or null when it keeps nothing usable. */
export function readRoomNews(raw: string | null): RoomNews | null {
	if (!raw) return null;
	try {
		return roomNewsOf(JSON.parse(raw)) ?? null;
	} catch {
		return null;
	}
}

/** How a room says it has something new: watched unless chosen otherwise. */
export function modeIn(news: RoomNews | null | undefined, room: RoomId): NewsMode {
	return news?.rooms.find((entry) => entry.room === room)?.mode ?? 'watch';
}

/** Whether Home draws its pulls at all. */
export const pullsOn = (news: RoomNews | null | undefined): boolean => news?.pulls !== false;

/** Whether Home points the way to a room when it has something new and is off the screen. */
export const pullsTo = (news: RoomNews | null | undefined, room: RoomId): boolean =>
	pullsOn(news) && modeIn(news, room) === 'watch';

/** The choices with one room's changed. */
export function withMode(news: RoomNews | null, room: RoomId, mode: NewsMode): RoomNews {
	const rest = (news?.rooms ?? []).filter((entry) => entry.room !== room);
	const rooms = tidy([...rest, { room, mode }]);
	return news?.pulls === false ? { pulls: false, rooms } : { rooms };
}

/** The choices with the pulls on or off. */
export function withPulls(news: RoomNews | null, on: boolean): RoomNews {
	const rooms = news?.rooms ?? [];
	return on ? { rooms } : { pulls: false, rooms };
}

/** Whether two sets of choices say the same. */
export const sameNews = (a: RoomNews | null, b: RoomNews | null): boolean =>
	JSON.stringify(a ?? WATCH_ALL) === JSON.stringify(b ?? WATCH_ALL);

/** The rooms this copy knows that are counted only, and those muted, in the order the site lists them. */
export function notWatched(news: RoomNews | null | undefined): { count: Room[]; mute: Room[] } {
	const out: { count: Room[]; mute: Room[] } = { count: [], mute: [] };
	for (const room of ROOMS) {
		const mode = modeIn(news, room.id);
		if (mode !== 'watch') out[mode].push(room);
	}
	return out;
}

/** What is new in each room, less the rooms that are muted. */
export function heard(counts: News, news: RoomNews | null | undefined): News {
	if (!news?.rooms.length) return counts;
	const out: News = {};
	for (const [room, count] of Object.entries(counts) as [RoomId, number][]) {
		if (modeIn(news, room) !== 'mute') out[room] = count;
	}
	return out;
}
