/**
 * Reactions, as the pages show them: the tallies on each thing, worked out
 * once from the rooms and shared by every bar of them on a page; the one
 * picker, which whatever wants an emoji opens beside itself; and the emoji
 * this browser used last, to offer first.
 *
 * There is one picker for the whole site, not one a line: a chat of 400
 * lines with a few hundred emoji under each would be a great deal to draw
 * for nothing.
 */

import { store } from '#lib/data/store.svelte.ts';
import { QUICK } from './emoji.ts';
import { reactionKey, tallies, toEmoji, type ReactionOn, type Tally } from './reactions.ts';

class Reacts {
	all = $derived(tallies(store.db.reactions));

	/** The tallies on one thing, in the order their emoji were first put on. */
	of(on: ReactionOn, id: string): Tally[] {
		return this.all.get(reactionKey(on, id)) ?? [];
	}
}

export const reacts = new Reacts();

/** What the picker is open for: the thing, what to call it, and the button it hangs from. */
export type PickFor = { on: ReactionOn; id: string; what: string; anchor: HTMLElement };

class Picker {
	for = $state.raw<PickFor | null>(null);

	/** Open the picker for a thing, or move it there from wherever it was. */
	open(target: PickFor) {
		this.for = target;
	}

	close() {
		this.for = null;
	}

	/** Whether it is open from this button. */
	openFrom(anchor: HTMLElement | undefined): boolean {
		return !!anchor && this.for?.anchor === anchor;
	}
}

export const picker = new Picker();

const RECENT_KEY = 'simcluster:emoji';
/** How many of the emoji used last are kept, and how many the picker's top row holds. */
const RECENT_KEPT = 16;
export const TOP_ROW = 8;

/** The emoji this browser has reacted with, latest first. */
export function recentEmoji(): string[] {
	try {
		const raw = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
		return Array.isArray(raw) ? raw.map((e) => toEmoji(String(e))).filter((e) => e !== null) : [];
	} catch {
		return [];
	}
}

/** Remember an emoji as just used. */
export function usedEmoji(emoji: string) {
	try {
		const next = [emoji, ...recentEmoji().filter((e) => e !== emoji)].slice(0, RECENT_KEPT);
		localStorage.setItem(RECENT_KEY, JSON.stringify(next));
	} catch {
		// A browser that keeps nothing still reacts; it just doesn't remember.
	}
}

/** The picker's top row: the emoji used last, then the usual ones, TOP_ROW in all. */
export function topRow(recent: readonly string[]): string[] {
	return [...new Set([...recent, ...QUICK])].slice(0, TOP_ROW);
}
