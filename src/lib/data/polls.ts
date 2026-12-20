/**
 * Small pure helpers for the polls room: whether a poll is open, how its
 * votes stand, who may see that, and how long it has left. No requests, so
 * they can be tested on their own.
 */

import type { Poll } from './types.ts';

/** Whether a poll still takes votes. */
export const isOpen = (poll: Poll, now: number) => poll.closes === null || now < poll.closes;

/** How many votes each answer has, in the poll's order. */
export function tally(poll: Poll): number[] {
	const counts = poll.options.map(() => 0);
	for (const { choice } of poll.votes) counts[choice] += 1;
	return counts;
}

/** Which answer `did` voted for, or null. */
export function choiceOf(poll: Poll, did: string | null | undefined): number | null {
	if (!did) return null;
	return poll.votes.find((vote) => vote.by === did)?.choice ?? null;
}

/**
 * Whether `did` gets to see how the votes stand: once they have voted, once
 * the poll has closed, or all along if whoever made it chose that.
 */
export function seesResults(poll: Poll, did: string | null | undefined, now: number): boolean {
	return poll.results === 'everyone' || !isOpen(poll, now) || choiceOf(poll, did) !== null;
}

/**
 * Each count as a whole percentage of the total, adding up to exactly 100
 * (or all 0 when nobody has voted): the largest remainders get the points
 * that rounding down leaves over, ties going to the earlier answer.
 */
export function percents(counts: readonly number[]): number[] {
	const total = counts.reduce((sum, n) => sum + n, 0);
	if (!total) return counts.map(() => 0);
	const exact = counts.map((n) => (n * 100) / total);
	const out = exact.map(Math.floor);
	let left = 100 - out.reduce((sum, n) => sum + n, 0);
	const order = exact
		.map((value, i) => ({ i, rest: value - Math.floor(value) }))
		.sort((a, b) => b.rest - a.rest || a.i - b.i);
	for (const { i } of order) {
		if (left-- <= 0) break;
		out[i] += 1;
	}
	return out;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** How long a poll can run, as the form offers it. Null is no end. */
export const DURATIONS: { label: string; ms: number | null }[] = [
	{ label: 'No end', ms: null },
	{ label: '1 hour', ms: HOUR },
	{ label: '1 day', ms: DAY },
	{ label: '3 days', ms: 3 * DAY },
	{ label: '1 week', ms: 7 * DAY }
];

/** A stretch of time in the largest unit that reads well: "40 min", "5 h", "3 days". */
function span(ms: number): string {
	const minutes = Math.max(1, Math.round(ms / MINUTE));
	if (minutes < 60) return `${minutes} min`;
	const hours = Math.round(ms / HOUR);
	if (hours < 48) return `${hours} h`;
	return `${Math.round(ms / DAY)} days`;
}

/** How long a poll has left, or how long ago it ended, in a few words. */
export function timeLeft(poll: Poll, now: number): string {
	if (poll.closes === null) return 'No end';
	const ms = poll.closes - now;
	if (ms > 0) return `Ends in ${span(ms)}`;
	return -ms < MINUTE ? 'Just ended' : `Ended ${span(-ms)} ago`;
}
