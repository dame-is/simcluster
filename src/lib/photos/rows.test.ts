import { describe, expect, it } from 'vitest';
import { fitFor, rowsFor, type Fit, type Row } from './rows.ts';

const FIT: Fit = { aim: 300, gap: 8, most: 540 };

/** How wide a row is drawn: each photo at its own shape, the row's height, with the gaps. */
const widthOf = (row: Row, ratios: number[], gap = FIT.gap) =>
	row.photos.reduce((sum, i) => sum + ratios[i] * row.height, 0) + gap * (row.photos.length - 1);

describe('rowsFor', () => {
	const mixed = [1.5, 0.75, 1.5, 1.33, 1, 2.4, 0.67, 1.5, 1.78, 0.8];

	it('places every photo once, in the album’s order', () => {
		const rows = rowsFor(mixed, 1100, FIT);
		expect(rows.flatMap((r) => r.photos)).toEqual(mixed.map((_, i) => i));
	});

	it('fills the width with every row but the last, each photo whole at its own shape', () => {
		const rows = rowsFor(mixed, 1100, FIT);
		for (const row of rows.slice(0, -1)) {
			expect(row.fills).toBe(true);
			expect(widthOf(row, mixed)).toBeCloseTo(1100, 6);
		}
	});

	it('keeps rows near the height aimed at', () => {
		for (const row of rowsFor(mixed, 1100, FIT).slice(0, -1)) {
			expect(row.height).toBeGreaterThan(FIT.aim * 0.6);
			expect(row.height).toBeLessThan(FIT.aim * 1.6);
		}
	});

	it('leaves a short last row at the height aimed at, rather than stretching it', () => {
		// Three landscape photos fill a row; the fourth is left on its own.
		const rows = rowsFor([1.5, 1.5, 1.5, 1.5], 1100, FIT);
		expect(rows.map((r) => r.photos)).toEqual([[0, 1, 2], [3]]);
		expect(rows[1]).toEqual({ height: FIT.aim, photos: [3], fills: false });
	});

	it('shows an album that fits in one row as large as the width allows, up to the most', () => {
		expect(rowsFor([1.5], 600, FIT)).toEqual([{ height: 400, photos: [0], fills: true }]);
		// A tall photo alone would be taller than the page: it stops at the most.
		expect(rowsFor([0.75], 1100, FIT)).toEqual([{ height: 540, photos: [0], fills: false }]);
		const pair = rowsFor([1.5, 1], 1100, FIT);
		expect(pair).toHaveLength(1);
		expect(pair[0].height).toBeGreaterThan(FIT.aim);
	});

	it('ends a row before a photo when that leaves it nearer the aim', () => {
		// A wide panorama after one photo: the photo keeps a row to itself rather than squeezing both.
		const rows = rowsFor([1.5, 1.5, 6], 900, FIT);
		expect(rows.map((r) => r.photos)).toEqual([[0, 1], [2]]);
	});

	it('takes a shape that isn’t a positive number as square', () => {
		const rows = rowsFor([NaN, -1, 0, Infinity], 1100, FIT);
		expect(rows.flatMap((r) => r.photos)).toEqual([0, 1, 2, 3]);
		expect(widthOf(rows[0], [1, 1, 1, 1])).toBeCloseTo(1100, 6);
	});

	it('lays out nothing without photos or a width', () => {
		expect(rowsFor([], 1000, FIT)).toEqual([]);
		expect(rowsFor([1.5], 0, FIT)).toEqual([]);
		expect(rowsFor([1.5], NaN, FIT)).toEqual([]);
	});
});

describe('fitFor', () => {
	it('aims higher on a wide page and never too low on a phone', () => {
		expect(fitFor(375)).toEqual({ aim: 220, gap: 4, most: 396 });
		expect(fitFor(1120)).toEqual({ aim: 336, gap: 8, most: 605 });
		expect(fitFor(3000).aim).toBe(340);
	});
});
