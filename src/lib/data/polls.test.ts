import { describe, expect, it } from 'vitest';
import {
	isOpen,
	percents,
	picksOf,
	runoff,
	seesResults,
	standing,
	tally,
	timeLeft
} from './polls.ts';
import type { Poll } from './types.ts';

const NOW = Date.parse('2026-12-20T12:00:00.000Z');
const HOUR = 3_600_000;

const poll = (over: Partial<Poll> = {}): Poll => ({
	id: 'did:plc:ada/3l',
	question: 'Tea or coffee?',
	options: ['Tea', 'Coffee', 'Neither'],
	method: 'single',
	results: 'voters',
	closes: null,
	by: { id: 'did:plc:ada', name: 'Ada' },
	at: NOW - HOUR,
	votes: [
		{ by: 'did:plc:bo', picks: [1] },
		{ by: 'did:plc:cy', picks: [1] },
		{ by: 'did:plc:di', picks: [0] }
	],
	...over
});

describe('isOpen', () => {
	it('takes votes until it closes, or for ever with no end', () => {
		expect(isOpen(poll(), NOW)).toBe(true);
		expect(isOpen(poll({ closes: NOW + 1 }), NOW)).toBe(true);
		expect(isOpen(poll({ closes: NOW }), NOW)).toBe(false);
	});
});

/** A poll with these votes, each a list of picks, cast by made-up members. */
const voted = (method: Poll['method'], options: string[], votes: number[][]) =>
	poll({ method, options, votes: votes.map((picks, k) => ({ by: `did:plc:m${k}`, picks })) });

describe('tally and picksOf', () => {
	it('counts each answer, and finds a member’s vote', () => {
		expect(tally(poll())).toEqual([1, 2, 0]);
		expect(picksOf(poll(), 'did:plc:cy')).toEqual([1]);
		expect(picksOf(poll(), 'did:plc:ada')).toBeNull();
		expect(picksOf(poll(), null)).toBeNull();
	});

	it('counts every answer picked where several may be, and first preferences when ranked', () => {
		const votes = [[0, 1], [1], [1, 2]];
		expect(tally(voted('multiple', ['a', 'b', 'c'], votes))).toEqual([1, 3, 1]);
		expect(tally(voted('ranked', ['a', 'b', 'c'], votes))).toEqual([1, 2, 0]);
	});
});

describe('runoff', () => {
	const ABCD = ['A', 'B', 'C', 'D'];

	it('is over in one count when an answer has more than half', () => {
		const run = runoff(voted('ranked', ABCD, [[0], [0], [0], [1], [2]]));
		expect(run.winners).toEqual([0]);
		expect(run.rounds).toHaveLength(1);
	});

	it('moves the votes of the answer with fewest to their next choice', () => {
		const run = runoff(voted('ranked', ABCD, [[0], [0], [0], [1], [1], [1], [2, 1]]));
		// D has none and goes first, on its own; then C, whose vote goes to B.
		expect(run.rounds.map((r) => r.out)).toEqual([[3], [2], []]);
		expect(run.rounds[2].counts).toEqual([3, 4, 0, 0]);
		expect(run.winners).toEqual([1]);
	});

	it('wants a majority of the votes still counting, not of every vote', () => {
		// C’s voter ranked nobody else, so after C goes out there are five votes, and A has three.
		const run = runoff(voted('ranked', ['A', 'B', 'C'], [[0], [0], [0], [1], [1], [2]]));
		expect(run.rounds.map((r) => r.live)).toEqual([6, 5]);
		expect(run.winners).toEqual([0]);
	});

	it('puts every answer with no votes out together', () => {
		const run = runoff(voted('ranked', ['A', 'B', 'C', 'D', 'E'], [[0], [0], [1], [1], [2]]));
		expect(run.rounds[0].out).toEqual([3, 4]);
	});

	it('breaks a tie for fewest by the latest count where they differed', () => {
		// After D goes, B and C have three each; C had fewer before, so C goes, and B wins on its votes.
		const votes = [[0], [0], [0], [0], [0], [1], [1], [1], [2, 1], [2, 1], [3, 2, 1]];
		const run = runoff(voted('ranked', ABCD, votes));
		expect(run.rounds.map((r) => r.out)).toEqual([[3], [2], []]);
		expect(run.rounds.some((r) => r.drawn)).toBe(false);
		expect(run.rounds[2].counts).toEqual([5, 6, 0, 0]);
		expect(run.winners).toEqual([1]);
	});

	it('draws when the tie goes all the way back, the same way every time, and calls it a tie when two are left level', () => {
		const ranked = voted('ranked', ['A', 'B', 'C'], [[0], [1], [2]]);
		const run = runoff(ranked);
		expect(run.rounds[0].drawn).toBe(true);
		expect(run.rounds[0].out).toHaveLength(1);
		expect(run.winners).toHaveLength(2);
		expect(runoff(ranked)).toEqual(run);
	});

	it('has no winner before anyone votes', () => {
		expect(runoff(voted('ranked', ABCD, [])).winners).toEqual([]);
	});
});

describe('standing', () => {
	it('gives shares of the votes, adding to 100, for one answer each', () => {
		expect(standing(poll())).toMatchObject({
			counts: [1, 2, 0],
			shares: [33, 67, 0],
			leaders: [1],
			runoff: null
		});
	});

	it('gives shares of the voters where several answers may be picked', () => {
		const it = standing(voted('multiple', ['a', 'b', 'c'], [[0, 1], [1], [1, 2]]));
		expect(it.shares).toEqual([33, 100, 33]);
		expect(it.leaders).toEqual([1]);
	});

	it('shows a ranked poll as its last count, with when each answer went out', () => {
		const votes = [[0], [0], [0], [0], [0], [1], [1], [1], [2, 1], [2, 1], [3, 2, 1]];
		const it = standing(voted('ranked', ['A', 'B', 'C', 'D'], votes));
		expect(it.shares).toEqual([45, 55, null, null]);
		expect(it.counts).toEqual([5, 6, 3, 1]);
		expect(it.outIn).toEqual([null, null, 2, 1]);
		expect(it.leaders).toEqual([1]);
	});

	it('has nobody ahead before anyone votes', () => {
		expect(standing(poll({ votes: [] })).leaders).toEqual([]);
	});
});

describe('seesResults', () => {
	it('shows how it stands to people who have voted, and to nobody else while it is open', () => {
		expect(seesResults(poll(), 'did:plc:bo', NOW)).toBe(true);
		expect(seesResults(poll(), 'did:plc:ada', NOW)).toBe(false);
		expect(seesResults(poll(), null, NOW)).toBe(false);
	});

	it('shows it to everyone when the poll says so, or once it has closed', () => {
		expect(seesResults(poll({ results: 'everyone' }), 'did:plc:ada', NOW)).toBe(true);
		expect(seesResults(poll({ closes: NOW - 1 }), 'did:plc:ada', NOW)).toBe(true);
	});
});

describe('percents', () => {
	it('adds up to 100, giving what rounding leaves over to the largest remainders', () => {
		expect(percents([1, 1, 1])).toEqual([34, 33, 33]);
		expect(percents([1, 2, 0])).toEqual([33, 67, 0]);
		expect(percents([2, 2, 2, 1])).toEqual([29, 29, 28, 14]);
		for (const counts of [
			[3, 3, 3, 3, 3, 3, 3],
			[1, 0, 0],
			[7, 11, 13, 17]
		]) {
			expect(percents(counts).reduce((a, b) => a + b, 0)).toBe(100);
		}
	});

	it('is all 0 before anyone votes', () => {
		expect(percents([0, 0])).toEqual([0, 0]);
	});
});

describe('timeLeft', () => {
	it('says how long is left, or how long ago it ended', () => {
		expect(timeLeft(poll(), NOW)).toBe('No end');
		expect(timeLeft(poll({ closes: NOW + 40 * 60_000 }), NOW)).toBe('Ends in 40 min');
		expect(timeLeft(poll({ closes: NOW - HOUR + 10_000 }), NOW)).toBe('Ended 1 h ago');
		expect(timeLeft(poll({ closes: NOW + 5 * HOUR }), NOW)).toBe('Ends in 5 h');
		expect(timeLeft(poll({ closes: NOW + 72 * HOUR }), NOW)).toBe('Ends in 3 days');
		expect(timeLeft(poll({ closes: NOW - 10_000 }), NOW)).toBe('Just ended');
		expect(timeLeft(poll({ closes: NOW - 26 * HOUR }), NOW)).toBe('Ended 26 h ago');
	});
});
