/**
 * The group's shelf: the tapes members have put up from the music board in
 * Create, for everyone in the group to play, keep and make something from.
 * Each is a record in the group's rooms space, in the repo of whoever put it
 * up (./record.ts has what the record holds, and src/lib/atproto/records.ts
 * reads and writes it), so a tape on this shelf says truly who it is by,
 * which a tape in a link cannot.
 *
 * This file is what the shelf decides: the order it is in and how many tapes
 * of one member's it shows, what putting a tape up does (change the one it
 * was put up as, or add one, made from another or from nothing), and what a
 * tape taken from it to the board is. A tape in someone's browser remembers
 * the one it was put up as (`shelved`) and the one it was made from
 * (`source`), both by their ids here (./tape.ts).
 *
 * Pure, so it can be tested without a browser. ./GroupShelf.svelte shows the
 * shelf and ./studio.svelte.ts opens a tape from it.
 */

import type { ShelfTape } from '#lib/data/types.ts';
import { isShelfId, type Tape } from './tape.ts';

/** How many tapes of one member's the shelf shows: their newest. More than that are not put up. */
export const SHELF_EACH = 24;

/** The shelf in order, the tape put up last first, with no more than SHELF_EACH of anyone's. */
export function shelfOf(tapes: readonly ShelfTape[]): ShelfTape[] {
	const held = new Map<string, number>();
	return [...tapes]
		.sort((a, b) => b.at - a.at || (a.id < b.id ? 1 : -1))
		.filter((entry) => {
			const n = (held.get(entry.by.id) ?? 0) + 1;
			held.set(entry.by.id, n);
			return n <= SHELF_EACH;
		});
}

/**
 * What putting a tape up would do, for the member `me`: change the one it
 * was put up as, while that is still theirs and still there; add one, which
 * says what it was made from if the tape knows; or nothing, when they have
 * as many up as the shelf shows.
 */
export type Putting =
	{ as: 'change'; id: string } | { as: 'new'; from: string | null } | { as: 'full' };

export function putting(tape: Tape, shelf: readonly ShelfTape[], me: string): Putting {
	const mine = shelf.filter((entry) => entry.by.id === me);
	if (tape.shelved && mine.some((entry) => entry.id === tape.shelved)) {
		return { as: 'change', id: tape.shelved };
	}
	if (mine.length >= SHELF_EACH) return { as: 'full' };
	return { as: 'new', from: tape.source ?? null };
}

/**
 * A tape from the shelf as the board opens it, with ids of the browser's
 * own. A member's own is the same tape, to change and put up again. Anyone
 * else's is where a new one starts: what is made of it says it came from
 * theirs.
 */
export function taken(entry: ShelfTape, mine: boolean, id: string, track: () => string): Tape {
	const { shelved: _shelved, source: _source, ...music } = entry.tape;
	return {
		...music,
		id,
		tracks: entry.tape.tracks.map((t) => ({ ...t, id: track() })),
		...(mine
			? { shelved: entry.id, ...(entry.from ? { source: entry.from } : {}) }
			: { source: entry.id })
	};
}

/** The tape on the shelf that one says it was made from, if it is still there. */
export const madeFrom = (entry: ShelfTape, shelf: readonly ShelfTape[]) =>
	entry.from ? (shelf.find((other) => other.id === entry.from) ?? null) : null;

/** How many tapes on the shelf say they were made from this one. */
export const remixesOf = (entry: ShelfTape, shelf: readonly ShelfTape[]) =>
	shelf.filter((other) => other.from === entry.id).length;

/** The address that opens a tape from the shelf on the board. */
export const shelfHref = (id: string) => `/create/music?shelf=${encodeURIComponent(id)}`;

/** The shelf tape an address asks for, if it asks for one. */
export function shelfIn(search: string): string | null {
	const id = new URLSearchParams(search).get('shelf');
	return isShelfId(id) ? id : null;
}
