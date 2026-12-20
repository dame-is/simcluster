import { describe, expect, it } from 'vitest';
import { asSeconds, GOAL, judge, verdictFor } from './seconds.ts';

describe('judge', () => {
	it('counts early and late alike, in whole milliseconds', () => {
		expect(judge(9_876.4)).toEqual({ off: 124, side: 'early' });
		expect(judge(10_124.4)).toEqual({ off: 124, side: 'late' });
	});

	it('calls a stop on the mark exact', () => {
		expect(judge(GOAL)).toEqual({ off: 0, side: 'exact' });
		expect(judge(GOAL + 0.3)).toEqual({ off: 0, side: 'exact' });
	});
});

describe('asSeconds', () => {
	it('shows thousandths', () => {
		expect(asSeconds(9_874)).toBe('9.874 s');
		expect(asSeconds(10_000)).toBe('10.000 s');
	});
});

describe('verdictFor', () => {
	it('has a word for every distance', () => {
		for (const off of [0, 40, 150, 400, 900, 5000]) expect(verdictFor(off)).not.toBe('');
	});
});
