import { describe, expect, it } from 'vitest';
import { HOME } from '#lib/ui/mark.ts';
import { outlines } from '#lib/ui/outlines.ts';

/*
 * src/lib/ui/outlines.ts works out the mark's three outlines. On 24 December
 * 2026 its sums were put in a cheaper order, so a moving mark costs less, and
 * these hold it to the paths it drew before, to the letter. src/lib/ui/mark.test.ts
 * checks that the outlines are the ones the logo draws.
 */

/** Accounts somewhere near where they stand, by nothing but sums, so every machine makes the same ones. */
function accounts(seed: number): [Float32Array, Float32Array, Float32Array, Float32Array] {
	let a = seed >>> 0;
	const roll = () => {
		a = (Math.imul(a, 1664525) + 1013904223) >>> 0;
		return a / 4294967296;
	};
	const n = HOME.length;
	const X = new Float32Array(n);
	const Y = new Float32Array(n);
	const W = new Float32Array(n * 3);
	const reach = new Float32Array(n);
	for (let i = 0; i < n; i++) {
		X[i] = HOME[i][0] + (roll() - 0.5) * 14;
		Y[i] = HOME[i][1] + (roll() - 0.5) * 14;
		W[i * 3 + HOME[i][2]] = 1;
		// Every fourth has accounts that are not there yet.
		reach[i] = seed % 4 === 3 && roll() < 0.3 ? 0 : 0.7 + roll() * 0.6;
	}
	// Every third has an account part of the way into another community.
	if (seed % 3 === 2) {
		const i = seed % n;
		W[i * 3 + HOME[i][2]] = 0.25;
		W[i * 3 + ((HOME[i][2] + 1) % 3)] = 0.75;
	}
	return [X, Y, W, reach];
}

/** A short mark of a long text: the same text gives the same one. */
function print(text: string): string {
	let h = 0x811c9dc5;
	for (let i = 0; i < text.length; i++) {
		h ^= text.charCodeAt(i);
		h = Math.imul(h, 0x01000193);
	}
	return (h >>> 0).toString(16).padStart(8, '0');
}

// What the outlines of accounts(1) to accounts(8) came to as the mark was before, at each grid the site draws on.
const BEFORE: Record<string, string[]> = {
	'2.5': [
		'8bc4f498',
		'b1d46f0d',
		'58a39065',
		'e731cb3d',
		'908f8705',
		'9b28500c',
		'b33fe9b6',
		'c45872a9'
	],
	'1.6': [
		'f3dfc921',
		'ee232a7b',
		'ad5f1440',
		'60614446',
		'e474e0ed',
		'55bad6e5',
		'e416055f',
		'70136171'
	],
	'1.2': [
		'9210f6c4',
		'48ac55dc',
		'217ab3f8',
		'e98a433a',
		'e033033b',
		'7ad29b33',
		'b0b39d4a',
		'd084cc6f'
	]
};

describe('the outlines', () => {
	it.each(Object.keys(BEFORE))('are the paths they were, on a grid of %s', (step) => {
		const now = BEFORE[step].map((_, k) =>
			print(outlines(...accounts(k + 1), Number(step)).join('|'))
		);

		expect(now).toEqual(BEFORE[step]);
	});

	it('are the same when worked out again, with other marks drawn in between', () => {
		const first = outlines(...accounts(2), 1.2);
		outlines(...accounts(5), 2.5);
		outlines(...accounts(7), 1.6);

		expect(outlines(...accounts(2), 1.2)).toEqual(first);
	});

	it('are closed paths of curves, written to two places', () => {
		for (const path of outlines(...accounts(1), 2.5)) {
			expect(path).toMatch(/^(M-?\d+(\.\d{1,2})? -?\d+(\.\d{1,2})?(Q[-\d. ]+)+Z)+$/);
		}
	});

	it('are nothing while nobody is there', () => {
		const [X, Y, W] = accounts(1);

		expect(outlines(X, Y, W, new Float32Array(HOME.length), 2.5)).toEqual(['', '', '']);
	});

	it('leave a community out while none of its accounts are there', () => {
		const [X, Y, W, reach] = accounts(1);
		HOME.forEach(([, , community], i) => {
			if (community === 1) reach[i] = 0;
		});
		const [first, second, third] = outlines(X, Y, W, reach, 2.5);

		expect(first).not.toBe('');
		expect(second).toBe('');
		expect(third).not.toBe('');
	});
});
