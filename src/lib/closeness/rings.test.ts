import { describe, expect, it } from 'vitest';
import {
	besideOf,
	distanceOf,
	EDGE,
	nearTop,
	radiusOf,
	seatsOf,
	sideOf,
	spread,
	type Band
} from './rings.ts';

const far = (simcluster?: number, simfriends?: number) =>
	distanceOf({ snapshot: '2026-12-22', scores: { simcluster, simfriends } });

describe('how far from the middle someone is', () => {
	it('is on a label’s line at a score of 0 for it', () => {
		expect(far(0, 0.5)).toBe(1);
		expect(far(-0.4, 0)).toBe(2);
	});

	it('runs from the middle to the edge as the scores fall', () => {
		expect(far(1, 1)).toBe(0);
		expect(far(-1, -1)).toBe(EDGE);
		const falling = [
			far(0.6, 1),
			far(0.1, 0.9),
			far(-0.05, 0.4),
			far(-0.2, 0.2),
			far(-0.4, 0.05),
			far(-0.6, -0.1),
			far(-0.9, -0.7)
		];
		expect(falling).toEqual([...falling].sort((a, b) => a! - b!));
		expect(new Set(falling).size).toBe(falling.length);
	});

	it('keeps to the side of each line that the label says', () => {
		for (const [inner, outer] of [
			[-0.01, 1],
			[-1, 0.01],
			[-0.5, 0.5]
		]) {
			expect(far(inner, outer), `${inner}, ${outer}`).toBeGreaterThan(1);
			expect(far(inner, outer), `${inner}, ${outer}`).toBeLessThan(2);
		}
		// Whatever the other score says, someone with the simcluster label is inside its line.
		expect(far(0.3, -0.9)).toBeLessThan(1);
	});

	it('makes do with simfriends alone, and says nothing without it', () => {
		expect(far(undefined, 0.25)).toBe(1.75);
		expect(far(undefined, -0.25)).toBe(2.25);
		expect(far(-0.25)).toBeNull();
		expect(far()).toBeNull();
	});
});

describe('the picture', () => {
	const bands: Band[] = [
		[0, 40],
		[80, 100],
		[130, 160]
	];

	it('keeps a disc clear of the lines, and on its own side of them', () => {
		expect([0, 0.5, 1, 1.001, 1.5, 2, 2.5, 3, 9, -1].map((d) => radiusOf(d, bands))).toEqual([
			0,
			20,
			40,
			expect.closeTo(80.02),
			90,
			100,
			145,
			160,
			160,
			0
		]);
	});

	it('spreads dots over a band, no two on top of each other', () => {
		const dots = spread(308, [67, 108]);
		expect(dots).toHaveLength(308);
		for (const { x, y } of dots) {
			expect(Math.hypot(x, y)).toBeGreaterThan(67);
			expect(Math.hypot(x, y)).toBeLessThan(108);
		}
		const nearest = Math.min(
			...dots.flatMap((a, i) => dots.slice(i + 1).map((b) => Math.hypot(a.x - b.x, a.y - b.y)))
		);
		// Each is drawn 5 units across at most.
		expect(nearest).toBeGreaterThan(5);
		expect(spread(0, [0, 50])).toEqual([]);
	});

	it('seats each account in its label’s band, on the side it has on the map', () => {
		// Four crowds on a map, right, below, left and above its middle, half of each in either band.
		const places = Array.from({ length: 80 }, (_, i) => {
			const angle = ((i % 4) * Math.PI) / 2 + ((i % 7) - 3) * 0.05;
			return {
				x: 500 + 200 * Math.cos(angle),
				y: 300 + 200 * Math.sin(angle),
				band: i % 8 < 4 ? 0 : 1
			};
		});
		const seats = seatsOf(places, bands);
		expect(seats).toHaveLength(80);
		expect(new Set(seats.map(({ x, y }) => `${x},${y}`)).size).toBe(80);
		seats.forEach(({ x, y }, i) => {
			const r = Math.hypot(x, y);
			expect(r).toBeGreaterThan(bands[places[i].band][0]);
			expect(r).toBeLessThan(bands[places[i].band][1]);
		});
		for (const crowd of [0, 1, 2]) {
			const side = sideOf(seats.filter((_, i) => i % 4 === crowd))!;
			const off = Math.abs(side - (crowd * Math.PI) / 2) % (2 * Math.PI);
			expect(Math.min(off, 2 * Math.PI - off)).toBeLessThan(Math.PI / 4);
		}
	});

	it('has no side for nobody, or for seats all round', () => {
		expect(sideOf([])).toBeNull();
		expect(
			sideOf([
				{ x: 5, y: 0 },
				{ x: -9, y: 0 }
			])
		).toBeNull();
		expect(sideOf([{ x: 0, y: 3 }])).toBeCloseTo(Math.PI / 2);
	});

	it('puts the padlock beside someone, clear of them and of the names at the top', () => {
		const gap = (a: number, b: number) => {
			const off = Math.abs(a - b) % (2 * Math.PI);
			return Math.min(off, 2 * Math.PI - off);
		};
		const top = -Math.PI / 2;
		for (let angle = -Math.PI; angle <= Math.PI; angle += 0.05) {
			const lock = besideOf(angle);
			expect(gap(lock, angle), `${angle}`).toBeCloseTo(0.4);
			// The names go to the foot of the lines when someone is at the top.
			if (!nearTop(angle)) expect(gap(lock, top), `${angle}`).toBeGreaterThan(0.6);
		}
		expect(nearTop(top)).toBe(true);
		expect(nearTop(0)).toBe(false);
		expect(nearTop(Math.PI)).toBe(false);
	});
});
