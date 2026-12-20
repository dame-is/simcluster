import { describe, expect, it } from 'vitest';
import { check, digitsOf, makeNumber, showFor, START, verdictFor } from './numbers.ts';

describe('makeNumber', () => {
	it('is as long as asked, and digits only', () => {
		for (const n of [1, START, 12, 40]) expect(makeNumber(n)).toMatch(new RegExp(`^\\d{${n}}$`));
	});

	it('never starts with a nought', () => {
		expect(makeNumber(5, () => 0)).toBe('10000');
		expect(makeNumber(3, () => 0.999999)).toBe('999');
	});
});

describe('showFor', () => {
	it('shows a longer number for longer', () => {
		expect(showFor(3)).toBe(2400);
		expect(showFor(10)).toBeGreaterThan(showFor(9));
	});
});

describe('check', () => {
	it('takes the number typed back, spaces and all', () => {
		expect(check('4815', '4815').right).toBe(true);
		expect(check('4815', ' 48 15 ').right).toBe(true);
		expect(digitsOf('48-15')).toBe('4815');
	});

	it('marks each digit typed in its place', () => {
		const result = check('4815', '4185');
		expect(result.right).toBe(false);
		expect(result.marks.map((m) => m.right)).toEqual([true, false, false, true]);
	});

	it('marks digits left out, and does not take a number that runs on', () => {
		expect(check('4815', '48').marks.map((m) => m.right)).toEqual([true, true, false, false]);
		expect(check('4815', '48150').right).toBe(false);
	});
});

describe('verdictFor', () => {
	it('has a word for every length', () => {
		for (const n of [1, 5, 7, 9, 12, 25]) expect(verdictFor(n)).not.toBe('');
	});
});
