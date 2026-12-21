import { describe, expect, it } from 'vitest';
import { MARGIN, nextSpot, tiltOf } from './place.ts';

const W = 800;
const H = 600;

describe('nextSpot', () => {
	it('puts the first tile at the top left, inside the margins', () => {
		expect(nextSpot([], 60, 30, W, H)).toEqual({ cx: W * MARGIN + 30, cy: H * MARGIN + 15 });
	});

	it('puts the next after the last on its row, a quarter of a tile’s height on', () => {
		const spot = nextSpot([{ cx: 100, cy: 50, w: 80, h: 30 }], 60, 30, W, H);
		expect(spot).toEqual({ cx: 100 + 40 + 7.5 + 30, cy: 50 });
	});

	it('starts a new row under the last when the row is full', () => {
		const spot = nextSpot([{ cx: 700, cy: 50, w: 100, h: 30 }], 60, 30, W, H);
		expect(spot.cx).toBe(W * MARGIN + 30);
		expect(spot.cy).toBeCloseTo(50 + 15 + 7.5 + 15);
	});

	it('follows the lowest row, wherever its tiles were put', () => {
		const spot = nextSpot(
			[
				{ cx: 600, cy: 50, w: 60, h: 30 },
				{ cx: 100, cy: 200, w: 60, h: 30 }
			],
			60,
			30,
			W,
			H
		);
		expect(spot.cy).toBe(200);
		expect(spot.cx).toBeGreaterThan(130);
	});

	it('never leaves the field', () => {
		const spot = nextSpot([{ cx: 400, cy: 590, w: 760, h: 30 }], 60, 30, W, H);
		expect(spot.cy).toBeLessThanOrEqual(H - 15);
	});
});

describe('tiltOf', () => {
	it('is a few degrees either way, the same each time', () => {
		for (const id of ['d0-moss', 'd1-stone', 'k12-the', 'n3.k0-owl']) {
			expect(tiltOf(id)).toBe(tiltOf(id));
			expect(Math.abs(tiltOf(id))).toBeLessThanOrEqual(3);
		}
	});
});
