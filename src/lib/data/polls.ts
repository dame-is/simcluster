/**
 * Small pure helpers for the polls room: whether a poll is open, how its
 * votes stand (by instant runoff, for a ranked poll), who may see that, and
 * how long it has left. No requests, so they can be tested on their own.
 */

import type { Poll } from './types.ts';

/** Whether a poll still takes votes. */
export const isOpen = (poll: Poll, now: number) => poll.closes === null || now < poll.closes;

/** The answers `did` voted for, in their order, or null if they have not voted. */
export function picksOf(poll: Poll, did: string | null | undefined): number[] | null {
	if (!did) return null;
	return poll.votes.find((vote) => vote.by === did)?.picks ?? null;
}

/**
 * Whether `did` gets to see how the votes stand: once they have voted, once
 * the poll has closed, or all along if whoever made it chose that.
 */
export function seesResults(poll: Poll, did: string | null | undefined, now: number): boolean {
	return poll.results === 'everyone' || !isOpen(poll, now) || picksOf(poll, did) !== null;
}

/**
 * How many votes each answer has, in the poll's order: each vote's first
 * answer in a single-answer or ranked poll (first preferences), and every
 * answer it names where members may pick several.
 */
export function tally(poll: Poll): number[] {
	const counts = poll.options.map(() => 0);
	for (const { picks } of poll.votes) {
		for (const pick of poll.method === 'multiple' ? picks : picks.slice(0, 1)) counts[pick] += 1;
	}
	return counts;
}

/** One count in an instant runoff. */
export type Round = {
	/** The votes each answer had in this count; an answer already out has none. */
	counts: number[];
	/** How many votes still counted: those that rank an answer not yet out. */
	live: number;
	/** The answers that went out after this count. */
	out: number[];
	/** Whether a draw chose which went out, the counts having tied all the way back. */
	drawn: boolean;
};

/** An instant runoff: each count in turn, and who won (two when the last two tie, none with no votes). */
export type Runoff = { rounds: Round[]; winners: number[] };

/**
 * Count a ranked poll by instant runoff. Each vote counts for its highest
 * ranked answer that is not out yet. An answer with more than half the
 * votes still counting wins. Otherwise the answer with the fewest goes out
 * and its votes move to their next choice, and so on.
 *
 * Answers with no votes go out together. When two or more tie for the
 * fewest, the one with fewer in the latest earlier count where they
 * differed goes out; when they tied in every count, a draw decides it,
 * seeded from the poll's id so that every member's app draws the same.
 * When the last two tie, the poll is a tie.
 */
export function runoff(poll: Pick<Poll, 'id' | 'options' | 'votes'>): Runoff {
	const left = new Set(poll.options.keys());
	const rounds: Round[] = [];
	for (;;) {
		const counts = poll.options.map(() => 0);
		let live = 0;
		for (const { picks } of poll.votes) {
			const top = picks.find((pick) => left.has(pick));
			if (top === undefined) continue;
			counts[top] += 1;
			live += 1;
		}
		const round: Round = { counts, live, out: [], drawn: false };
		rounds.push(round);
		if (!live) return { rounds, winners: [] };

		const still = [...left];
		const best = Math.max(...still.map((i) => counts[i]));
		if (best * 2 > live || still.length === 1) {
			return { rounds, winners: still.filter((i) => counts[i] === best) };
		}
		const fewest = Math.min(...still.map((i) => counts[i]));
		let last = still.filter((i) => counts[i] === fewest);
		if (fewest > 0 && last.length > 1) {
			if (still.length === 2) return { rounds, winners: still };
			for (let r = rounds.length - 2; r >= 0 && last.length > 1; r--) {
				const low = Math.min(...last.map((i) => rounds[r].counts[i]));
				last = last.filter((i) => rounds[r].counts[i] === low);
			}
			if (last.length > 1) {
				last = [draw(`${poll.id} ${rounds.length}`, last)];
				round.drawn = true;
			}
		}
		round.out = last;
		for (const i of last) left.delete(i);
	}
}

/** One of `among`, picked the same way from the same seed every time. */
function draw(seed: string, among: readonly number[]): number {
	// FNV-1a, which is short and spreads well enough for picking one of a few.
	const hash = (text: string) => {
		let h = 0x811c9dc5;
		for (let k = 0; k < text.length; k++) h = Math.imul(h ^ text.charCodeAt(k), 0x01000193);
		return h >>> 0;
	};
	return among.reduce((a, b) => (hash(`${seed} ${b}`) < hash(`${seed} ${a}`) ? b : a));
}

/** How a poll stands, as its card shows it. */
export type Standing = {
	/** Votes for each answer: in a ranked poll, in the last count it was in. */
	counts: number[];
	/**
	 * Each answer's share as a whole percentage: of the votes, or in a poll
	 * that takes several answers, of the members who voted. Null for an
	 * answer out of a runoff.
	 */
	shares: (number | null)[];
	/** The answers ahead: the most votes, or the runoff's winners. None before anyone votes. */
	leaders: number[];
	/** For a ranked poll, the runoff; null otherwise. */
	runoff: Runoff | null;
	/** In a ranked poll, the count each answer went out after (from 1), or null while it is in. */
	outIn: (number | null)[];
};

export function standing(poll: Poll): Standing {
	const none = poll.options.map(() => null);
	if (poll.method === 'ranked') {
		const run = runoff(poll);
		const outIn: (number | null)[] = [...none];
		run.rounds.forEach((round, r) => round.out.forEach((i) => (outIn[i] = r + 1)));
		const final = run.rounds.at(-1)!;
		const counts = poll.options.map((_, i) =>
			outIn[i] === null ? final.counts[i] : run.rounds[outIn[i]! - 1].counts[i]
		);
		const inside = percents(final.counts);
		return {
			counts,
			shares: poll.options.map((_, i) => (outIn[i] === null ? inside[i] : null)),
			leaders: run.winners,
			runoff: run,
			outIn
		};
	}
	const counts = tally(poll);
	const voters = poll.votes.length;
	const shares =
		poll.method === 'multiple'
			? counts.map((n) => (voters ? Math.round((n * 100) / voters) : 0))
			: percents(counts);
	const most = Math.max(...counts);
	return {
		counts,
		shares,
		leaders: most > 0 ? counts.flatMap((n, i) => (n === most ? [i] : [])) : [],
		runoff: null,
		outIn: [...none]
	};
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
