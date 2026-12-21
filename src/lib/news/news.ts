/**
 * What is new in each room since the person in this browser last looked in
 * it, worked out from what the rooms already read, so nothing more is
 * fetched. Home marks each room's tile with how many new things it holds,
 * and draws a pull at the window's edge towards a room that has some and is
 * off the screen (src/lib/floor/).
 *
 * New is what someone else wrote, dated after the room was last looked at
 * (./looked.svelte.ts):
 *
 *   chat         lines
 *   forum        threads and replies
 *   polls        polls and comments on them
 *   lab          projects
 *   arcade       scores
 *   icebreakers  answers and replies to them, and the day's question once a
 *                new day has begun
 *   whiteboard   drawings, and notes put up, moved or changed
 *   rainshare    asks, once the board has been opened this visit (it is
 *                read only from its own room, src/lib/rainshare/)
 *   photos       albums, once the photos have been opened this visit (they
 *                are read only from their own room, src/lib/photos/)
 *
 * The chat room holds every room's channel (src/lib/talk/channels.ts), so
 * its count is of lines in any of them. A line already read in its channel,
 * from the chat over a room or the chat room's list, is not counted again.
 *
 * Votes, upvotes and reactions are not counted: they are small, and come in
 * runs. The rooms that read public data (the Feed, the listening room, the
 * Map, the Directory, the Forge and Landmarks) read it only on their own
 * pages, so they have nothing to say here.
 *
 * Pure, so it can be tested without a browser.
 */

import { dayOf } from '#lib/data/prompts.ts';
import type { Db } from '#lib/data/types.ts';
import { roomById, type RoomId } from '#lib/rooms.ts';
import type { ChannelId } from '#lib/talk/channels.ts';

/** How many new things each room holds, for the rooms that hold any. */
export type News = Partial<Record<RoomId, number>>;

/** When a room was last looked at, in milliseconds. 0 is not known, and then nothing in it is called new. */
export type LookedAt = (room: RoomId) => number;

/**
 * An ask on the Rainshare board (src/lib/rainshare/board.ts), or an album in
 * the Photos room (src/lib/photos/album.ts), as far as this needs it.
 */
export type AskLike = { at: number; mine: boolean };

/** What the rooms with spaces of their own have read, once they have been opened: null until then. */
export type Pooled = { asks?: readonly AskLike[] | null; albums?: readonly AskLike[] | null };

/**
 * How far ahead of now something may be dated and still count: a clock a
 * minute fast is let off (as src/lib/atproto/records.ts lets off a drawing).
 * Anything dated further ahead is not new until its date comes, and looking
 * at a room marks it looked at no further ahead than this, so that one line
 * dated next year cannot leave the room saying nothing is new until then.
 */
export const AHEAD = 60_000;

/**
 * Something in a room: when it is dated, and the DID of whoever wrote it, or
 * null for nobody (the day's question). A chat line also has its channel.
 */
type Dated = { at: number; by: string | null; channel?: ChannelId };

/** Leaves out what stands as a stub (src/lib/blocks): nothing from someone hidden counts as new. */
const unveiled = <T extends { veil?: unknown }>(list: readonly T[]) => list.filter((x) => !x.veil);

/** Everything a room holds that can be new, dated and with whose it is. */
function itemsIn(room: RoomId, db: Db, { asks, albums }: Pooled, me: string): Dated[] {
	switch (room) {
		case 'chat':
			return unveiled(db.messages).map((m) => ({ at: m.at, by: m.by.id, channel: m.channel }));
		case 'forum':
			return unveiled([...db.threads, ...db.replies]).map((t) => ({ at: t.at, by: t.by.id }));
		case 'polls':
			return unveiled([...db.polls, ...db.comments]).map((p) => ({ at: p.at, by: p.by.id }));
		case 'lab':
			return db.experiments.map((e) => ({ at: e.at, by: e.by.id }));
		case 'arcade':
			return db.scores.map((s) => ({ at: s.at, by: s.by.id }));
		case 'icebreakers':
			return [...db.answers, ...unveiled(db.answerReplies)].map((a) => ({ at: a.at, by: a.by.id }));
		case 'whiteboard':
			return [
				...db.drawings.map((d) => ({ at: d.at, by: d.by.id })),
				...db.notes.map((n) => ({ at: Math.max(n.at, n.moved), by: n.by.id }))
			];
		case 'rainshare':
			return (asks ?? []).map((a) => ({ at: a.at, by: a.mine ? me : null }));
		case 'photos':
			return (albums ?? []).map((a) => ({ at: a.at, by: a.mine ? me : null }));
		default:
			return [];
	}
}

/** The rooms that can have news. */
export const NEWSY: readonly RoomId[] = [
	'chat',
	'forum',
	'polls',
	'lab',
	'arcade',
	'icebreakers',
	'whiteboard',
	'rainshare',
	'photos'
];

/**
 * How many new things each room holds for the member `me`: what others
 * wrote after the room was last looked at. A room with nothing new is left
 * out. `seen`, if given, is the time of the last line read in each channel
 * of chat, and a line no later than that is not new either.
 */
export function newsOf(
	db: Db,
	me: string,
	lookedAt: LookedAt,
	{
		now,
		asks = null,
		albums = null,
		seen
	}: Pooled & { now: number; seen?: (channel: ChannelId) => number }
): News {
	const out: News = {};
	for (const room of NEWSY) {
		const since = lookedAt(room);
		if (!(since > 0)) continue;
		let count = 0;
		for (const item of itemsIn(room, db, { asks, albums }, me)) {
			const after = item.channel && seen ? Math.max(since, seen(item.channel)) : since;
			if (item.at > after && item.at <= now + AHEAD && item.by !== me) count++;
		}
		// A new day brings a new question, whoever's it is.
		if (room === 'icebreakers' && dayOf(now) > dayOf(since)) count++;
		if (count) out[room] = count;
	}
	return out;
}

/**
 * How far looking at a room now marks it looked at: now, or the date of the
 * latest thing in it if that is later, so a line written by a clock that
 * runs a little fast is not new again once it has been seen. Never further
 * ahead than AHEAD.
 */
export function lookedUpTo(room: RoomId, db: Db, now: number, pooled: Pooled = {}): number {
	let upTo = now;
	for (const item of itemsIn(room, db, pooled, '')) {
		if (item.at > upTo && item.at <= now + AHEAD) upTo = item.at;
	}
	return upTo;
}

/** A count as a tile or a pull shows it: past 99 it stops counting. */
export const shownCount = (count: number): string | number => (count > 99 ? '99+' : count);

/** A count in words, for a screen reader and a room's card. */
export const newWords = (count: number): string =>
	`${count > 99 ? 'More than 99' : count.toLocaleString()} new since you last looked`;

/* ── What a browser keeps (./looked.svelte.ts) ── */

/** What is kept: when keeping track began, and when each room was last looked at, in milliseconds. */
export type Kept = { since: number; rooms: Partial<Record<RoomId, number>> };

export const NOTHING: Kept = { since: 0, rooms: {} };

/** What a browser holds for an account, checked: a room that is not one, or a look that is not a time, is left out. */
export function readKept(raw: string | null): Kept {
	if (!raw) return NOTHING;
	try {
		const value = JSON.parse(raw) as { since?: unknown; rooms?: unknown };
		const since = Number(value?.since);
		const rooms: Kept['rooms'] = {};
		if (value?.rooms && typeof value.rooms === 'object') {
			for (const [room, at] of Object.entries(value.rooms as Record<string, unknown>)) {
				if (roomById(room) && typeof at === 'number' && Number.isFinite(at) && at > 0) {
					rooms[room as RoomId] = at;
				}
			}
		}
		return { since: Number.isFinite(since) && since > 0 ? since : 0, rooms };
	} catch {
		return NOTHING;
	}
}

/** Two records of the same browser's looking put together: the earlier start, and the later look at each room. */
export function together(a: Kept, b: Kept): Kept {
	const since = a.since && b.since ? Math.min(a.since, b.since) : a.since || b.since;
	const rooms: Kept['rooms'] = { ...a.rooms };
	for (const [room, at] of Object.entries(b.rooms) as [RoomId, number][]) {
		if (at > (rooms[room] ?? 0)) rooms[room] = at;
	}
	return { since, rooms };
}

/* ── What the account keeps (src/lib/settings) ── */

/**
 * When each room was last looked at, as the person's settings record keeps
 * it (`roomsLooked` in net.simcluster.preferences), so that every device
 * they sign in on agrees on what is new. Dates are written as the record
 * writes them. A room this copy of the site does not know (one a newer copy
 * added) is kept as it is, so writing from here never takes it away.
 */
export type Looks = { since?: string; rooms: { room: string; at: string }[] };

/** How many rooms a record may name, which is more than there will ever be. */
const MOST_ROOMS = 64;

const isDate = (v: unknown): v is string =>
	typeof v === 'string' && v.length <= 64 && Number.isFinite(Date.parse(v));
const isRoomName = (v: unknown): v is string =>
	typeof v === 'string' && /^[a-z0-9-]{1,64}$/.test(v);

/** The rooms of a record, one entry each, the later where one is named twice, in order of name. */
function byRoom(entries: Iterable<{ room: string; at: string }>): Looks['rooms'] {
	const best = new Map<string, string>();
	for (const { room, at } of entries) {
		const had = best.get(room);
		if (had === undefined || Date.parse(at) > Date.parse(had)) best.set(room, at);
	}
	return [...best]
		.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
		.slice(0, MOST_ROOMS)
		.map(([room, at]) => ({ room, at }));
}

/**
 * What a record holds, checked: undefined when it holds nothing usable. The
 * record is the person's own, but another app with access to the space
 * could have written it. A look dated further ahead of `now` than a clock
 * running fast explains (`AHEAD`) is left out: it would keep its room from
 * saying anything is new until then, on every device.
 */
export function looksOf(value: unknown, now = Date.now()): Looks | undefined {
	if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
	const v = value as { since?: unknown; rooms?: unknown };
	const fits = (at: unknown): at is string => isDate(at) && Date.parse(at) <= now + AHEAD;
	const rooms = byRoom(
		(Array.isArray(v.rooms) ? v.rooms.slice(0, MOST_ROOMS * 2) : []).filter(
			(entry): entry is { room: string; at: string } =>
				!!entry && typeof entry === 'object' && isRoomName(entry.room) && fits(entry.at)
		)
	);
	const since = fits(v.since) ? v.since : undefined;
	if (!since && !rooms.length) return undefined;
	return since ? { since, rooms } : { rooms };
}

/**
 * Two records of looking put together, from wherever each came: the earlier
 * start, and the later look at each room. Neither ever undoes the other, so
 * a device that looked less never sends the account back.
 */
export function laterLooks(a: Looks | undefined, b: Looks | undefined): Looks | undefined {
	if (!a) return b;
	if (!b) return a;
	const since =
		a.since && b.since
			? Date.parse(b.since) < Date.parse(a.since)
				? b.since
				: a.since
			: (a.since ?? b.since);
	const rooms = byRoom([...a.rooms, ...b.rooms]);
	return since ? { since, rooms } : { rooms };
}

/** A record of looking as this browser keeps it: the rooms this copy knows, in milliseconds. */
export function keptOf(looks: Looks): Kept {
	const rooms: Kept['rooms'] = {};
	for (const { room, at } of looks.rooms) {
		if (roomById(room)) rooms[room as RoomId] = Date.parse(at);
	}
	const since = looks.since ? Date.parse(looks.since) : 0;
	return { since, rooms };
}

/** What this browser keeps, as the record writes it. */
export function looksFrom(kept: Kept): Looks {
	const rooms = byRoom(
		(Object.entries(kept.rooms) as [RoomId, number][]).map(([room, at]) => ({
			room,
			at: new Date(at).toISOString()
		}))
	);
	return kept.since ? { since: new Date(kept.since).toISOString(), rooms } : { rooms };
}

/**
 * Whether this browser has looked in a room later than the account says:
 * then the account has to catch up. When keeping track began does not count
 * by itself, so signing in writes nothing until a room has been looked at.
 */
export function ahead(kept: Kept, theirs: Looks | undefined): boolean {
	const known = new Map((theirs?.rooms ?? []).map(({ room, at }) => [room, Date.parse(at)]));
	return (Object.entries(kept.rooms) as [RoomId, number][]).some(
		([room, at]) => at > (known.get(room) ?? 0)
	);
}
