import { describe, expect, it } from 'vitest';
import { nextDelay, ROUNDS, summarise, verdictFor } from './reaction.ts';

describe('nextDelay', () => {
	it('waits between 1.2 and 3.8 seconds', () => {
		expect(nextDelay(() => 0)).toBe(1200);
		expect(nextDelay(() => 0.5)).toBe(2500);
		expect(nextDelay(() => 0.999999)).toBe(3800);
	});
});

describe('summarise', () => {
	it('averages the rounds and keeps the fastest', () => {
		expect(summarise([200, 300, 250])).toEqual({ average: 250, best: 200 });
	});
	it('has nothing to say about no rounds', () => {
		expect(summarise([])).toBeNull();
	});
});

describe('verdictFor', () => {
	it('has a word for every time', () => {
		for (const ms of [150, 220, 300, 400, 900]) expect(verdictFor(ms)).not.toBe('');
	});
});

describe('ROUNDS', () => {
	it('is a handful', () => {
		expect(ROUNDS).toBe(5);
	});
});
