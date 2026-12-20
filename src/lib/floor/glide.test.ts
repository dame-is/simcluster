import { describe, expect, it } from 'vitest';
import { AT_REST, give, pulled, speedOf, type Sample } from './glide.ts';

describe('pulled', () => {
	it('starts where it was let go and ends where it is going', () => {
		expect(pulled(40, 200, 0, 0)).toBe(40);
		expect(pulled(40, 200, 1.5, 0)).toBe(40);
		expect(pulled(40, 200, 0, 2000)).toBeCloseTo(200, 5);
		expect(pulled(40, 200, -2, 2000)).toBeCloseTo(200, 5);
	});

	it('leaves at the speed it had, so the release is not a jolt', () => {
		// Far from where it is going, and close to it: the first millisecond is the throw's.
		expect(pulled(0, 0, 1.2, 1) - 0).toBeCloseTo(1.2, 1);
		expect(pulled(0, 0, -0.8, 1) - 0).toBeCloseTo(-0.8, 1);
	});

	it('arrives from rest without passing the place or turning back', () => {
		let last = 0;
		for (let ms = 0; ms <= 1500; ms += 16) {
			const at = pulled(0, 300, 0, ms);
			expect(at).toBeGreaterThanOrEqual(last);
			expect(at).toBeLessThanOrEqual(300);
			last = at;
		}
	});

	it('is all but there in half a second', () => {
		expect(Math.abs(pulled(0, 300, 0, 500) - 300)).toBeLessThan(2);
	});

	it('carries on the way it was thrown before it is drawn back', () => {
		// Thrown away from where it is going: it goes on a little, then comes back.
		const soon = pulled(0, 100, -2, 40);
		expect(soon).toBeLessThan(0);
		expect(pulled(0, 100, -2, 600)).toBeGreaterThan(soon);
		// Thrown hard at it: it passes, and comes back to it.
		const reach = Math.max(...Array.from({ length: 60 }, (_, i) => pulled(0, 100, 3, i * 16)));
		expect(reach).toBeGreaterThan(100);
		expect(pulled(0, 100, 3, 2000)).toBeCloseTo(100, 4);
	});
});

describe('speedOf', () => {
	/** A drag that moves `dx` and `dy` every 16ms, for `count` readings. */
	const drag = (count: number, dx: number, dy = 0, k = 1): Sample[] =>
		Array.from({ length: count }, (_, i) => ({ at: i * 16, x: i * dx, y: i * dy, k }));

	it('is how fast the floor was going over its last moments', () => {
		const speed = speedOf(drag(6, 16, -8), 80);
		expect(speed.x).toBeCloseTo(1);
		expect(speed.y).toBeCloseTo(-0.5);
	});

	it('goes by the end of the drag, not the start of it', () => {
		// Slow for a while, then quick: only the last tenth of a second counts.
		const slow = Array.from({ length: 20 }, (_, i) => ({ at: i * 16, x: i, y: 0, k: 1 }));
		const end = slow[slow.length - 1];
		const quick = Array.from({ length: 7 }, (_, i) => ({
			at: end.at + (i + 1) * 16,
			x: end.x + (i + 1) * 32,
			y: 0,
			k: 1
		}));
		expect(speedOf([...slow, ...quick], quick[6].at).x).toBeCloseTo(2);
	});

	it('is at rest when the finger stopped before it lifted', () => {
		expect(speedOf(drag(6, 16), 80 + 61)).toBe(AT_REST);
	});

	it('is at rest with nothing to go by', () => {
		expect(speedOf([], 0)).toBe(AT_REST);
		expect(speedOf(drag(1, 16), 0)).toBe(AT_REST);
	});

	it('is at rest after a pinch', () => {
		const pinch = drag(6, 16).map((sample, i) => ({ ...sample, k: 1 + i * 0.02 }));
		expect(speedOf(pinch, 80)).toBe(AT_REST);
	});

	it('counts no flick as faster than the fastest, and keeps its direction', () => {
		const speed = speedOf(drag(6, 160, 120), 80);
		expect(Math.hypot(speed.x, speed.y)).toBeCloseTo(3);
		expect(speed.x / speed.y).toBeCloseTo(160 / 120);
	});
});

describe('give', () => {
	it('gives nothing when nothing is pulled', () => {
		expect(give(0, 400)).toBe(0);
		expect(give(50, 0)).toBe(0);
	});

	it('gives about half of a small pull', () => {
		expect(give(10, 400)).toBeGreaterThan(5);
		expect(give(10, 400)).toBeLessThan(5.5);
	});

	it('gives less the further it is pulled, and never the whole span', () => {
		const steps = [50, 100, 200, 400, 800, 5000].map((over) => give(over, 400));
		for (let i = 1; i < steps.length; i++) {
			expect(steps[i]).toBeGreaterThan(steps[i - 1]);
			// Each further stretch of the pull moves it less than the stretch before.
		}
		expect(steps[1] - steps[0]).toBeLessThan(steps[0]);
		expect(steps[steps.length - 1]).toBeLessThan(400);
	});

	it('gives the same either way', () => {
		expect(give(-120, 400)).toBeCloseTo(-give(120, 400));
	});
});
