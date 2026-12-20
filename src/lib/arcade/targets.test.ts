import { describe, expect, it } from 'vitest';
import {
	FARTHEST,
	hits,
	MIDDLE,
	NEAREST,
	nextSpot,
	RADIUS,
	TARGETS,
	verdictFor
} from './targets.ts';

/** The same run of numbers every time. */
function seeded(seed: number) {
	return () => {
		seed = (seed * 1_664_525 + 1_013_904_223) % 4_294_967_296;
		return seed / 4_294_967_296;
	};
}

describe('nextSpot', () => {
	it('puts every target on the field, a fair distance from the one before', () => {
		const random = seeded(7);
		let at = MIDDLE;
		for (let i = 0; i < 500; i++) {
			const next = nextSpot(at, random);
			for (const v of [next.x, next.y]) {
				expect(v).toBeGreaterThanOrEqual(RADIUS);
				expect(v).toBeLessThanOrEqual(1 - RADIUS);
			}
			const d = Math.hypot(next.x - at.x, next.y - at.y);
			expect(d).toBeGreaterThanOrEqual(NEAREST - 1e-9);
			expect(d).toBeLessThanOrEqual(FARTHEST + 1e-9);
			at = next;
		}
	});

	it('still finds somewhere when chance keeps missing', () => {
		// Always the same corner, which is no distance from a target already there.
		const corner = { x: 0.085, y: 0.085 };
		const next = nextSpot(corner, () => 0);
		const d = Math.hypot(next.x - corner.x, next.y - corner.y);
		expect(d).toBeGreaterThanOrEqual(NEAREST);
		expect(d).toBeLessThanOrEqual(FARTHEST);
	});
});

describe('hits', () => {
	it('takes a press on the target, and nothing past its edge', () => {
		expect(hits(MIDDLE, MIDDLE)).toBe(true);
		expect(hits(MIDDLE, { x: 0.5 + RADIUS * 0.99, y: 0.5 })).toBe(true);
		expect(hits(MIDDLE, { x: 0.5 + RADIUS * 1.01, y: 0.5 })).toBe(false);
	});
});

describe('the run', () => {
	it('is twenty targets', () => {
		expect(TARGETS).toBe(20);
	});

	it('has a word for every average', () => {
		for (const ms of [300, 450, 550, 700, 1200]) expect(verdictFor(ms)).not.toBe('');
	});
});
