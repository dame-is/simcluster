/*
 * How many of the Directory's cards to make with each frame
 * (src/lib/directory/People.svelte). The list has several hundred, so after
 * the first screenful they are made a batch to a frame, each account holding
 * its place with an empty cell until its card is there.
 *
 * A batch is 48 cards, as it has always been, unless somebody is typing.
 * 48 cards are 60 milliseconds of work on a fast computer and a quarter of a
 * second on a phone four times slower, and the page can hear a key only
 * between batches. The filter over the list is where that is felt: each
 * letter taken back brings accounts back, a batch at a time, while the next
 * letter waits. So for half a second after a key, once the cards still to
 * make are all below the window, a batch is as many as were made in
 * `BUDGET` the last time, and no fewer than `LEAST`. Whatever is in the
 * window, or above it, is made at the pace it always was, so nothing
 * anybody can see comes later, and the rest come at the usual pace once the
 * typing stops.
 *
 * Two wider changes were tried on 24 December 2026 and left out. Smaller
 * batches the whole time: a frame costs something whatever is made in it,
 * about 7 milliseconds on a fast computer, so with a quarter of the cards to
 * a frame the last of 537 came a quarter later on a slowed phone, to
 * nobody's gain when nobody was pressing anything. And smaller batches
 * while somebody scrolls: they are heading for the cards not yet made, and
 * in a wide window slowed four times, with the wheel turning, the last card
 * came after 14 seconds where it had after 6.
 *
 * Pure, so it can be tested: People.svelte times each batch, notes each key
 * typed into a field, looks where the next card's cell is, and asks here
 * for the size of the next batch.
 */

/** How many cards a frame makes while nobody is typing. */
export const USUAL = 48;

/** The fewest a frame makes, however slow the last ones were, so the list always fills. */
export const LEAST = 12;

/** How long making one frame's cards may take while somebody is typing, in milliseconds. */
export const BUDGET = 10;

/** How long after a key somebody counts as typing, in milliseconds. */
export const LATELY = 500;

/** When the last key was, before there has been one. */
export const NEVER = -Infinity;

/**
 * How long a card takes to make, in milliseconds, after a batch of `made`
 * cards that took `took`: the mean of what it was and what this batch says,
 * so one slow frame (the browser tidying its memory, say) does not shrink
 * the next batch by itself. 0 is not known yet.
 */
export function timed(each: number, took: number, made: number): number {
	if (!(made > 0) || !(took >= 0) || !Number.isFinite(took)) return each;
	const latest = took / made;
	return each > 0 ? (each + latest) / 2 : latest;
}

/**
 * Whether a key pressed on `target` is somebody typing: one in a field, as
 * the filter's are. A key anywhere else is a shortcut or scrolls the page,
 * and whoever scrolls is heading for the cards not yet made.
 */
export function types(target: { tagName?: string; isContentEditable?: boolean } | null): boolean {
	if (!target) return false;
	return (
		target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable === true
	);
}

/**
 * Whether the cards still to make are all below the window, given where the
 * next one's cell starts, measured from the window's top, and how tall the
 * window is. Not known, as in the ledger, is no: the usual batch is the safe
 * one.
 */
export const below = (top: number | undefined, height: number): boolean =>
	top !== undefined && top >= height;

/** Whether there was a key in the half second before `now`, given when the last one was. */
export const lately = (last: number, now: number): boolean => now - last < LATELY;

/**
 * How many cards the next frame makes, given how long a card takes and
 * whether it may be a small batch: somebody is typing, and the cards still
 * to make are below the window.
 */
export function batch(each: number, small: boolean): number {
	if (!small) return USUAL;
	// Not timed yet: the least, in case this is a slow device.
	const fits = each > 0 ? Math.floor(BUDGET / each) : LEAST;
	return Math.max(LEAST, Math.min(USUAL, fits));
}
