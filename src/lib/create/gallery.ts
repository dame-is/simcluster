/**
 * The group's shelf as Music's front page lays it out: which of its tapes
 * show, and in what order. A member can look for a tape by its name or by
 * who saved it, keep to one member's tapes, keep to tapes with an
 * instrument on them, and put the shelf in another order.
 *
 * Pure, so it can be tested. ./gallery.svelte.ts holds what the member
 * chose, and ./Gallery.svelte draws the keys for choosing and the tapes
 * that are left. What is on the shelf at all is ./group.ts.
 */

import { count } from '#lib/data/text.ts';
import type { ShelfTape } from '#lib/data/types.ts';
import { KIND_IDS, type Kind } from './tape.ts';

/** The orders the shelf can be put in. The first is the shelf's own: the tape saved last first. */
export const ORDERS = [
	{ id: 'new', name: 'Newest' },
	{ id: 'old', name: 'Oldest' },
	{ id: 'made', name: 'Most made from' },
	{ id: 'name', name: 'A to Z' },
	{ id: 'fast', name: 'Fastest' },
	{ id: 'slow', name: 'Slowest' }
] as const;
export type Order = (typeof ORDERS)[number]['id'];

export const isOrder = (value: unknown): value is Order =>
	ORDERS.some((order) => order.id === value);

/** What an instrument is called on its key, which has less room than a module's name. */
export const WITH: Record<Kind, string> = {
	drums: 'Drums',
	synth: 'Synth',
	strings: 'Strings',
	theremin: 'Theremin',
	pads: 'Pads',
	voice: 'Voice'
};

/** What a member is looking at the shelf for. */
export type Looking = {
	/** Words to find in a tape's name or its maker's. */
	find: string;
	order: Order;
	/** One member's tapes, by that member's id, or null for everyone's. */
	by: string | null;
	/** Instruments a tape must have, every one of them. */
	with: readonly Kind[];
};

/** The whole shelf as it comes. */
export const WHOLE: Looking = { find: '', order: 'new', by: null, with: [] };

/** Whether anything is left out: the order alone leaves nothing out. */
export const narrowed = (looking: Looking) =>
	!!looking.find.trim() || looking.by !== null || looking.with.length > 0;

/** The instruments there are on the shelf, in the order the board lists them. */
export function kindsOn(shelf: readonly ShelfTape[]): Kind[] {
	return KIND_IDS.filter((kind) =>
		shelf.some((entry) => entry.tape.tracks.some((track) => track.kind === kind))
	);
}

export type Maker = { id: string; name: string; tapes: number };

/** Who has tapes on the shelf, by name, with the member first where they have any. */
export function makersOn(shelf: readonly ShelfTape[], me: string | null): Maker[] {
	const makers = new Map<string, Maker>();
	for (const { by } of shelf) {
		const maker = makers.get(by.id) ?? { id: by.id, name: by.name, tapes: 0 };
		maker.tapes++;
		makers.set(by.id, maker);
	}
	return [...makers.values()].sort(
		(a, b) =>
			Number(b.id === me) - Number(a.id === me) ||
			a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }) ||
			(a.id < b.id ? -1 : 1)
	);
}

/**
 * What was chosen, as far as it still fits the shelf: a member whose tapes
 * have all gone is no longer kept to, nor an instrument that no tape has,
 * so that deleting a tape can't leave the shelf looking empty with nothing
 * on the page to say why.
 */
export function fitting(looking: Looking, shelf: readonly ShelfTape[]): Looking {
	const by = looking.by && shelf.some((entry) => entry.by.id === looking.by) ? looking.by : null;
	const there = kindsOn(shelf);
	const kinds = looking.with.filter((kind) => there.includes(kind));
	if (by === looking.by && kinds.length === looking.with.length) return looking;
	return { ...looking, by, with: kinds };
}

/** Letters as someone types them: no capitals, and no accents to get wrong. */
const plain = (text: string) => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();

/** The tapes of the shelf that fit what is looked for, in the order asked for. */
export function shown(shelf: readonly ShelfTape[], looking: Looking): ShelfTape[] {
	const words = plain(looking.find).split(/\s+/).filter(Boolean);
	const kept = shelf.filter((entry) => {
		if (looking.by && entry.by.id !== looking.by) return false;
		const has = (kind: Kind) => entry.tape.tracks.some((track) => track.kind === kind);
		if (!looking.with.every(has)) return false;
		if (!words.length) return true;
		const said = plain(`${entry.tape.name} ${entry.by.name}`);
		return words.every((word) => said.includes(word));
	});
	return ordered(kept, looking.order, shelf);
}

/**
 * Tapes in an order. Two that the order can't tell apart stay as the shelf
 * has them, the one saved last first. `shelf` is the whole of it, since how
 * many tapes were made from one counts those that don't show.
 */
function ordered(tapes: ShelfTape[], order: Order, shelf: readonly ShelfTape[]): ShelfTape[] {
	switch (order) {
		case 'new':
			return tapes;
		case 'old':
			return tapes.reverse();
		case 'name':
			return tapes.sort((a, b) =>
				a.tape.name.localeCompare(b.tape.name, 'en', { sensitivity: 'base', numeric: true })
			);
		case 'fast':
			return tapes.sort((a, b) => b.tape.bpm - a.tape.bpm);
		case 'slow':
			return tapes.sort((a, b) => a.tape.bpm - b.tape.bpm);
		case 'made': {
			const made = new Map<string, number>();
			for (const { from } of shelf) if (from) made.set(from, (made.get(from) ?? 0) + 1);
			return tapes.sort((a, b) => (made.get(b.id) ?? 0) - (made.get(a.id) ?? 0));
		}
	}
}

/** "12 tapes", or "3 of 12 tapes" when some are left out. */
export const tally = (showing: number, all: number, looking: Looking) =>
	narrowed(looking) ? `${showing.toLocaleString()} of ${count(all, 'tape')}` : count(all, 'tape');
