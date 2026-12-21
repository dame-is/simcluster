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
 *   icebreakers  answers, and the day's question once a new day has begun
 *   whiteboard   drawings, and notes put up, moved or changed
 *   rainshare    asks, once the board has been opened this visit (it is
 *                read only from its own room, src/lib/rainshare/)
 *
 * Votes, upvotes and reactions are not counted: they are small, and come in
 * runs. The rooms that read public data (the Feed, the listening room, the
 * Map, the Directory and Landmarks) read it only on their own pages, so they
 * have nothing to say here.
 *
 * Pure, so it can be tested without a browser.
 */

import { dayOf } from '#lib/data/prompts.ts';
import type { Db } from '#lib/data/types.ts';
import { roomById, type RoomId } from '#lib/rooms.ts';

/** How many new things each room holds, for the rooms that hold any. */
export type News = Partial<Record<RoomId, number>>;

/** When a room was last looked at, in milliseconds. 0 is not known, and then nothing in it is called new. */
export type LookedAt = (room: RoomId) => number;

/** An ask on the Rainshare board, as far as this needs it (src/lib/rainshare/board.ts). */
export type AskLike = { at: number; mine: boolean };

/**
 * How far ahead of now something may be dated and still count: a clock a
 * minute fast is let off (as src/lib/atproto/records.ts lets off a drawing).
 * Anything dated further ahead is not new until its date comes, and looking
 * at a room marks it looked at no further ahead than this, so that one line
 * dated next year cannot leave the room saying nothing is new until then.
 */
export const AHEAD = 60_000;

/** Something in a room: when it is dated, and the DID of whoever wrote it, or null for nobody (the day's question). */
type Dated = { at: number; by: string | null };

/** Everything a room holds that can be new, dated and with whose it is. */
function itemsIn(room: RoomId, db: Db, asks: readonly AskLike[] | null, me: string): Dated[] {
	switch (room) {
		case 'chat':
			return db.messages.map((m) => ({ at: m.at, by: m.by.id }));
		case 'forum':
			return [...db.threads, ...db.replies].map((t) => ({ at: t.at, by: t.by.id }));
		case 'polls':
			return [...db.polls, ...db.comments].map((p) => ({ at: p.at, by: p.by.id }));
		case 'lab':
			return db.experiments.map((e) => ({ at: e.at, by: e.by.id }));
		case 'arcade':
			return db.scores.map((s) => ({ at: s.at, by: s.by.id }));
		case 'icebreakers':
			return db.answers.map((a) => ({ at: a.at, by: a.by.id }));
		case 'whiteboard':
			return [
				...db.drawings.map((d) => ({ at: d.at, by: d.by.id })),
				...db.notes.map((n) => ({ at: Math.max(n.at, n.moved), by: n.by.id }))
			];
		case 'rainshare':
			return (asks ?? []).map((a) => ({ at: a.at, by: a.mine ? me : null }));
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
	'rainshare'
];

/**
 * How many new things each room holds for the member `me`: what others
 * wrote after the room was last looked at. A room with nothing new is left
 * out.
 */
export function newsOf(
	db: Db,
	me: string,
	lookedAt: LookedAt,
	{ now, asks = null }: { now: number; asks?: readonly AskLike[] | null }
): News {
	const out: News = {};
	for (const room of NEWSY) {
		const since = lookedAt(room);
		if (!(since > 0)) continue;
		let count = 0;
		for (const item of itemsIn(room, db, asks, me)) {
			if (item.at > since && item.at <= now + AHEAD && item.by !== me) count++;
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
export function lookedUpTo(
	room: RoomId,
	db: Db,
	now: number,
	asks: readonly AskLike[] | null = null
): number {
	let upTo = now;
	for (const item of itemsIn(room, db, asks, '')) {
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
