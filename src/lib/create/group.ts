/**
 * The group's shelf: the tapes members have put up from the music board in
 * Create, for everyone in the group to play, keep and make something from.
 * Each is a record in the group's rooms space, in the repo of whoever put it
 * up (./record.ts has what the record holds, and src/lib/atproto/records.ts
 * reads and writes it), so a tape on this shelf says truly who it is by,
 * which a tape in a link cannot.
 *
 * Saving a tape is putting it here. There is no other saving: until a tape
 * is saved, the browser it is being made in holds on to it so that nothing
 * is lost, and that is all.
 *
 * This file is what the shelf decides: the order it is in and how many tapes
 * of one member's it shows, what saving a tape does (change the one it was
 * saved as, or add one, made from another or from nothing), where a tape
 * stands with the shelf, which tapes are a member's own, and what a tape
 * taken from the shelf to the board is. A tape in someone's browser
 * remembers the one it was saved as (`shelved`) and the one it was made
 * from (`source`), both by their ids here (./tape.ts).
 *
 * Pure, so it can be tested without a browser. ./Gallery.svelte shows the
 * shelf, as Music's front page, and ./gallery.ts decides which of its tapes
 * show there and in what order. ./group.svelte.ts saves to it, ./Shelf.svelte
 * lists a member's own tapes, and ./studio.svelte.ts opens a tape from it.
 */

import type { ShelfTape } from '#lib/data/types.ts';
import { sameMusic, shelvable } from './record.ts';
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
 * Where a tape in someone's browser stands with the shelf, which decides
 * what Save does:
 *
 * - `up`: it is there as theirs, and `same` says whether it is there as it
 *   is here. Changed here since, the one there can be changed to match.
 * - `off`: it is not there, and Save puts it there.
 * - `bare`: there is nothing on it that the shelf keeps. `voices` says the
 *   tape has modules all the same, and every one is a voice, whose take
 *   stays in the browser.
 * - `full`: they have as many up as the shelf shows of one member's.
 * - `unchanged`: it is still just the tape `of` it was made from, which is
 *   someone's on the shelf, so it would be their tape under another name.
 */
export type Standing =
	| { is: 'up'; id: string; same: boolean }
	| { is: 'off'; from: ShelfTape | null }
	| { is: 'bare'; voices: boolean }
	| { is: 'full' }
	| { is: 'unchanged'; of: ShelfTape };

export function standing(tape: Tape, shelf: readonly ShelfTape[], me: string): Standing {
	const how = putting(tape, shelf, me);
	if (how.as === 'change') {
		const there = shelf.find((entry) => entry.id === how.id);
		return { is: 'up', id: how.id, same: !!there && sameMusic(tape, there.tape) };
	}
	if (!shelvable(tape)) return { is: 'bare', voices: tape.tracks.length > 0 };
	if (how.as === 'full') return { is: 'full' };
	const source = how.from ? (shelf.find((entry) => entry.id === how.from) ?? null) : null;
	if (source && sameMusic(tape, source.tape)) return { is: 'unchanged', of: source };
	return { is: 'off', from: source };
}

/**
 * Why a tape cannot be saved as it stands, in words for whoever pressed
 * Save. Nothing for one that can be.
 */
export function cannotSave(stand: Standing): string {
	switch (stand.is) {
		case 'bare':
			return stand.voices
				? 'A voice stays in this browser, so there is nothing here to save yet. Add another module.'
				: 'There is nothing on this tape to save yet. Add a module first.';
		case 'full':
			return `The shelf holds ${SHELF_EACH} tapes of yours. Delete one to save another.`;
		case 'unchanged':
			return `This is “${stand.of.tape.name}” by ${stand.of.by.name}, as it is on the shelf. Change something, and Save puts yours beside it.`;
		default:
			return '';
	}
}

/**
 * How one of a member's own tapes is kept: `saved`, on the shelf as it is
 * here; `changed`, on the shelf, and changed in this browser since; or
 * `draft`, not on the shelf, so in this browser only.
 */
export type Kept = 'saved' | 'changed' | 'draft';

/** What is said under one of a member's own tapes. */
export const KEPT_SAID: Record<Kept, string> = {
	saved: 'Saved',
	changed: 'Changed',
	draft: 'Not saved'
};

/**
 * One of a member's own tapes: the tape as this browser has it, or as it is
 * on the shelf where this browser has none (`local` says which), with the
 * one on the shelf it was saved as, if it is there.
 */
export type Mine = { tape: Tape; entry: ShelfTape | null; local: boolean; kept: Kept };

/**
 * A member's own tapes: the ones this browser holds, and the ones they have
 * saved that it does not, which is how their tapes are the same wherever
 * they sign in. The one changed last is first. Signed out, `me` is null and
 * every tape is a draft.
 */
export function yours(
	local: readonly Tape[],
	shelf: readonly ShelfTape[],
	me: string | null
): Mine[] {
	const mine = me ? shelf.filter((entry) => entry.by.id === me) : [];
	const held = new Set<string>();
	const here: (Mine & { at: number })[] = local.map((tape) => {
		const entry = mine.find((one) => one.id === tape.shelved) ?? null;
		if (entry) held.add(entry.id);
		const kept: Kept = !entry ? 'draft' : sameMusic(tape, entry.tape) ? 'saved' : 'changed';
		return { tape, entry, local: true, kept, at: tape.changed };
	});
	const there = mine
		.filter((entry) => !held.has(entry.id))
		.map((entry) => ({
			tape: entry.tape,
			entry,
			local: false,
			kept: 'saved' as const,
			at: entry.changed
		}));
	return [...here, ...there].sort((a, b) => b.at - a.at).map(({ at: _at, ...one }) => one);
}

/**
 * A tape from the shelf as the board opens it, with ids of the browser's
 * own. A member's own is the same tape, to change and save again. Anyone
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
