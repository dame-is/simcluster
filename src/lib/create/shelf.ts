/**
 * The shelf: the tapes someone has made on the music board in the Create room, as
 * this browser keeps them, with which one was open and how the board was set.
 * Nothing here is in the group's rooms space: a tape stays in the browser it
 * was made in until it is put on the group's shelf (./group.ts), which is a
 * record there, or its link is sent somewhere (./link.ts).
 *
 * What is read back is checked like anything else that was stored, since a
 * browser's storage can be written by hand, and the key and the fields stay
 * as they are.
 *
 * Pure, so it can be tested without a browser. ./studio.svelte.ts reads and
 * writes it.
 */

import { tapeFrom, type Tape } from './tape.ts';

export const SHELF_KEY = 'simcluster-create-v1';

/** How many tapes are kept. Past that, the one changed longest ago goes. */
export const MOST_TAPES = 40;

/** The steps a note played by hand can be brought to: a whole one, a half or a quarter. */
export const SNAPS = [
	{ id: 1, name: 'Step' },
	{ id: 0.5, name: 'Half' },
	{ id: 0.25, name: 'Free' }
] as const;
export type Snap = (typeof SNAPS)[number]['id'];

export type Shelf = {
	/** The tape that was open, by its id. */
	open: string | null;
	/** The tapes, the one changed last first. */
	tapes: Tape[];
	/** Whether the click is on while the tape plays, and what played notes are brought to. */
	click: boolean;
	snap: Snap;
};

export const EMPTY: Shelf = { open: null, tapes: [], click: false, snap: 1 };

const newestFirst = (tapes: Tape[]) => [...tapes].sort((a, b) => b.changed - a.changed);

/** The shelf from what the browser kept, or an empty one. */
export function shelfFrom(text: string | null, now: number): Shelf {
	if (!text) return EMPTY;
	let value: unknown;
	try {
		value = JSON.parse(text);
	} catch {
		return EMPTY;
	}
	if (typeof value !== 'object' || value === null) return EMPTY;
	const kept = value as Record<string, unknown>;
	const seen = new Set<string>();
	const tapes: Tape[] = [];
	for (const item of Array.isArray(kept.tapes) ? kept.tapes : []) {
		const tape = tapeFrom(item, now);
		if (!tape || seen.has(tape.id)) continue;
		seen.add(tape.id);
		tapes.push(tape);
	}
	const shelf = newestFirst(tapes).slice(0, MOST_TAPES);
	const open = typeof kept.open === 'string' && shelf.some((t) => t.id === kept.open);
	return {
		open: open ? (kept.open as string) : null,
		tapes: shelf,
		click: kept.click === true,
		snap: SNAPS.some((s) => s.id === kept.snap) ? (kept.snap as Snap) : 1
	};
}

/** The shelf with a tape put on it, in place of the one with its id if there was one. */
export function keeping(shelf: Shelf, tape: Tape): Shelf {
	const others = shelf.tapes.filter((t) => t.id !== tape.id);
	return { ...shelf, tapes: newestFirst([tape, ...others]).slice(0, MOST_TAPES) };
}

/** The shelf with a tape taken off it. */
export function without(shelf: Shelf, id: string): Shelf {
	return {
		...shelf,
		open: shelf.open === id ? null : shelf.open,
		tapes: shelf.tapes.filter((t) => t.id !== id)
	};
}

/** The shelf as the browser keeps it. */
export const stored = (shelf: Shelf) => JSON.stringify({ v: 1, ...shelf });
