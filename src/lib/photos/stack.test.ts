import { describe, expect, it } from 'vitest';
import { PILE, PRINTS, pileFor, widthIn } from './stack.ts';

describe('pileFor', () => {
	const id = 'at://did:plc:abc/social.grain.gallery/3lb2';

	it('puts the cover on top and at most two of the next photos under it', () => {
		const pile = pileFor(id, [1.5, 0.75, 1, 1.33, 2]);
		expect(pile).toHaveLength(PRINTS);
		expect(pile.map((p) => [p.photo, p.depth])).toEqual([
			[0, 0],
			[1, 1],
			[2, 2]
		]);
	});

	it('turns the cover least and the prints under it opposite ways', () => {
		const [cover, under, last] = pileFor(id, [1.5, 1.5, 1.5]);
		expect(Math.abs(cover.tilt)).toBeLessThanOrEqual(0.8);
		for (const print of [under, last]) {
			expect(Math.abs(print.tilt)).toBeGreaterThanOrEqual(2);
			expect(Math.abs(print.tilt)).toBeLessThanOrEqual(5.5);
		}
		expect(Math.sign(under.tilt)).toBe(-Math.sign(last.tilt));
	});

	it('leaves the cover in the middle and pushes the prints under it the way they lean', () => {
		const [cover, ...under] = pileFor(id, [1.5, 1.5, 1.5]);
		expect(cover.shift).toEqual([0, 0]);
		for (const print of under) {
			const [across, down] = print.shift;
			expect(Math.sign(across)).toBe(Math.sign(print.tilt));
			expect(Math.abs(across)).toBeGreaterThanOrEqual(0.02);
			expect(Math.abs(across)).toBeLessThanOrEqual(0.05);
			expect(Math.abs(down)).toBeLessThanOrEqual(0.03);
		}
	});

	it('draws an album the same each time, and different albums differently', () => {
		expect(pileFor(id, [1.5, 1])).toEqual(pileFor(id, [1.5, 1]));
		const tilts = new Set(
			['a', 'b', 'c', 'd', 'e', 'f'].map((k) => pileFor(`${id}${k}`, [1, 1])[1].tilt)
		);
		expect(tilts.size).toBeGreaterThan(3);
	});

	it('fits each whole photo in the box at its own shape', () => {
		const [wide, tall] = pileFor(id, [2, 0.75]);
		expect(wide.width).toBe(1);
		expect(tall.width).toBeCloseTo((0.75 / PILE) * 0.94, 6);
		expect(tall.shape).toBe(0.75);
	});

	it('gives an album with no photos one blank print', () => {
		expect(pileFor(id, [])).toEqual([
			{ photo: null, depth: 0, tilt: 0, shift: [0, 0], width: widthIn(4 / 3), shape: 4 / 3 }
		]);
	});

	it('takes a shape that isn’t a positive number as square', () => {
		expect(pileFor(id, [NaN])[0]).toMatchObject({ shape: 1, width: 1 / PILE });
	});
});

describe('widthIn', () => {
	it('fills the width with a photo wider than the box, and keeps a taller one to the box’s height', () => {
		expect(widthIn(PILE)).toBe(1);
		expect(widthIn(3)).toBe(1);
		expect(widthIn(PILE / 2)).toBeCloseTo(0.5, 6);
		expect(widthIn(3, 1)).toBeCloseTo(0.94, 6);
	});
});
