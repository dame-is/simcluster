import { describe, expect, it } from 'vitest';
import { choiceOf, isOpen, percents, seesResults, tally, timeLeft } from './polls.ts';
import type { Poll } from './types.ts';

const NOW = Date.parse('2026-12-20T12:00:00.000Z');
const HOUR = 3_600_000;

const poll = (over: Partial<Poll> = {}): Poll => ({
	id: 'did:plc:ada/3l',
	question: 'Tea or coffee?',
	options: ['Tea', 'Coffee', 'Neither'],
	results: 'voters',
	closes: null,
	by: { id: 'did:plc:ada', name: 'Ada' },
	at: NOW - HOUR,
	votes: [
		{ by: 'did:plc:bo', choice: 1 },
		{ by: 'did:plc:cy', choice: 1 },
		{ by: 'did:plc:di', choice: 0 }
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

describe('tally and choiceOf', () => {
	it('counts each answer, and finds a member’s vote', () => {
		expect(tally(poll())).toEqual([1, 2, 0]);
		expect(choiceOf(poll(), 'did:plc:cy')).toBe(1);
		expect(choiceOf(poll(), 'did:plc:ada')).toBeNull();
		expect(choiceOf(poll(), null)).toBeNull();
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
