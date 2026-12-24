/**
 * How much of a channel's log is drawn (./Channel.svelte). A full log is
 * four hundred lines, and only the latest are drawn when it opens. The
 * older ones are drawn as the reader goes back towards them, a batch at a
 * time, and as far back as a line that a link asks for.
 *
 * What is drawn is everything from one line on (`from`), by where that line
 * stands in the channel's order and not by a count: lines come and go above
 * it and below it, as the oldest leave the log and others are read late or
 * join a stub, and none of that should change what the reader has before
 * them.
 *
 * Pure, so it can be tested.
 */

import type { Mark } from './channels.ts';

/** How many lines are drawn when a log opens. */
export const AT_ONCE = 60;
/** How many more are drawn each time the reader nears the oldest of those drawn. */
export const AT_A_TIME = 20;
/** How many windows of lines are kept drawn above the window: with less than that, the next batch is drawn. */
export const AHEAD = 2;

const older = (a: Mark, b: Mark) => a.at < b.at || (a.at === b.at && a.id < b.id);

const markOf = ({ key, at, id }: Mark): Mark => ({ key, at, id });

/** The line the drawing starts from once `held` of the oldest are left out: null when none are. */
const fromWith = (lines: readonly Mark[], held: number): Mark | null =>
	held > 0 && held < lines.length ? markOf(lines[held]) : null;

/** The line to draw from when a log opens: null when it is short enough to draw whole. */
export const fromAtFirst = (lines: readonly Mark[]): Mark | null =>
	fromWith(lines, lines.length - AT_ONCE);

/** How many of the oldest lines are not drawn: those that stand before `from`. */
export function heldBefore(lines: readonly Mark[], from: Mark | null): number {
	if (!from) return 0;
	let held = 0;
	while (held < lines.length && older(lines[held], from)) held++;
	// Never the whole log: if everything in it now stands before the line, it is drawn from the top.
	return held < lines.length ? held : 0;
}

/** The line to draw from once the next batch of older lines is drawn. */
export const fromAfterMore = (lines: readonly Mark[], from: Mark | null): Mark | null =>
	fromWith(lines, heldBefore(lines, from) - AT_A_TIME);

/**
 * The line to draw from for the line at `at` to be drawn, with a batch
 * above it so that it does not stand at the very top. As it was, when that
 * line is drawn already or is not in the log.
 */
export function fromToReach(lines: readonly Mark[], from: Mark | null, at: number): Mark | null {
	if (at < 0 || at >= heldBefore(lines, from)) return from;
	return fromWith(lines, at - AT_A_TIME);
}

/**
 * Whether more should be drawn: some is left, and less than `AHEAD` windows
 * of lines stand above the window. `above` is how far down the log is
 * scrolled, and `height` how tall its window is.
 */
export const wantsMore = (held: number, above: number, height: number): boolean =>
	held > 0 && above < AHEAD * height;
