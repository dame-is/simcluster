import { describe, expect, it } from 'vitest';
import {
	fitCircle,
	pathLength,
	resample,
	scoreCircle,
	scoreFor,
	verdictFor,
	type Point
} from './circle.ts';

/** Points round an ellipse centred on (200, 200), `turns` times round. */
const ellipse = (rx: number, ry: number, turns = 1, n = 240): Point[] =>
	Array.from({ length: Math.round(n * turns) + 1 }, (_, i) => {
		const a = (i / n) * 2 * Math.PI;
		return { x: 200 + rx * Math.cos(a), y: 200 + ry * Math.sin(a) };
	});

const square = (half: number, per = 40): Point[] => {
	const corners = [
		[-1, -1],
		[1, -1],
		[1, 1],
		[-1, 1],
		[-1, -1]
	];
	const out: Point[] = [];
	for (let c = 0; c < 4; c++) {
		for (let i = 0; i < per; i++) {
			const t = i / per;
			out.push({
				x: 200 + half * (corners[c][0] + (corners[c + 1][0] - corners[c][0]) * t),
				y: 200 + half * (corners[c][1] + (corners[c + 1][1] - corners[c][1]) * t)
			});
		}
	}
	out.push({ x: 200 - half, y: 200 - half });
	return out;
};

const scoreOf = (points: Point[]) => {
	const result = scoreCircle(points);
	if (!result.ok) throw new Error(`not scored: ${result.reason}`);
	return result;
};

describe('resample', () => {
	it('spaces points evenly along a straight line and keeps both ends', () => {
		const out = resample(
			[
				{ x: 0, y: 0 },
				{ x: 7, y: 0 },
				{ x: 20, y: 0 }
			],
			4
		);
		expect(out.map((p) => p.x)).toEqual([0, 4, 8, 12, 16, 20]);
	});

	it('measures along the line, round a corner', () => {
		const out = resample(
			[
				{ x: 0, y: 0 },
				{ x: 10, y: 0 },
				{ x: 10, y: 10 }
			],
			4
		);
		expect(out).toHaveLength(6);
		expect(out[3]).toEqual({ x: 10, y: 2 });
		expect(out.at(-1)).toEqual({ x: 10, y: 10 });
	});

	it('keeps an end that falls between steps', () => {
		const out = resample(
			[
				{ x: 0, y: 0 },
				{ x: 10, y: 0 }
			],
			4
		);
		expect(out.map((p) => p.x)).toEqual([0, 4, 8, 10]);
	});
});

describe('fitCircle', () => {
	it('finds the circle through points on one', () => {
		const fit = fitCircle(ellipse(80, 80))!;
		expect(fit.cx).toBeCloseTo(200, 6);
		expect(fit.cy).toBeCloseTo(200, 6);
		expect(fit.r).toBeCloseTo(80, 6);
	});

	it('finds it from an arc alone', () => {
		const fit = fitCircle(ellipse(80, 80, 0.3))!;
		expect(fit.r).toBeCloseTo(80, 4);
	});

	it('has no answer for points on a line', () => {
		expect(fitCircle(Array.from({ length: 20 }, (_, i) => ({ x: i * 5, y: i * 5 })))).toBeNull();
	});
});

describe('scoreCircle', () => {
	it('gives a true circle full marks', () => {
		const result = scoreOf(ellipse(90, 90));
		expect(result.score).toBe(100);
		expect(result.turn).toBeCloseTo(1, 2);
		expect(result.circle.r).toBeCloseTo(90, 1);
	});

	it('does not care which way round or how big', () => {
		expect(scoreOf(ellipse(90, 90).reverse()).score).toBe(100);
		expect(scoreOf(ellipse(40, 40)).score).toBe(100);
		expect(scoreOf(ellipse(300, 300)).score).toBe(100);
	});

	it('ignores what is drawn past one full turn', () => {
		expect(scoreOf(ellipse(90, 90, 1.3)).score).toBe(100);
	});

	it('marks down a squashed circle, more the more it is squashed', () => {
		const slight = scoreOf(ellipse(90, 82)).score;
		const more = scoreOf(ellipse(90, 65)).score;
		expect(slight).toBeLessThan(100);
		expect(slight).toBeGreaterThan(80);
		expect(more).toBeLessThan(slight);
	});

	it('marks a square well below a good circle', () => {
		const result = scoreOf(square(80));
		expect(result.score).toBeLessThan(60);
		expect(result.score).toBeGreaterThan(20);
	});

	it('marks down a circle left open', () => {
		const most = scoreOf(ellipse(90, 90, 0.9));
		const half = scoreOf(ellipse(90, 90, 0.5));
		expect(most.turn).toBeCloseTo(0.9, 2);
		expect(most.score).toBeGreaterThan(80);
		expect(most.score).toBeLessThan(90);
		expect(half.score).toBeLessThan(40);
	});

	it('turns away what is not a circle at all', () => {
		expect(scoreCircle([])).toEqual({ ok: false, reason: 'short' });
		expect(scoreCircle(ellipse(10, 10))).toEqual({ ok: false, reason: 'short' });
		expect(scoreCircle(ellipse(20, 20))).toEqual({ ok: false, reason: 'small' });
		expect(scoreCircle(Array.from({ length: 60 }, (_, i) => ({ x: i * 5, y: 100 })))).toEqual({
			ok: false,
			reason: 'line'
		});
		// A gentle bend is still a line.
		expect(scoreCircle(ellipse(900, 900, 0.05, 2000))).toEqual({ ok: false, reason: 'line' });
	});

	it('gives the same drawing the same score', () => {
		const drawing = ellipse(90, 75).map((p, i) => ({
			x: p.x + Math.sin(i) * 3,
			y: p.y + Math.cos(i * 1.7) * 3
		}));
		expect(scoreCircle(drawing)).toEqual(scoreCircle(drawing));
	});
});

describe('scoreFor', () => {
	it('stays between 0 and 100', () => {
		expect(scoreFor(0, 1)).toBe(100);
		expect(scoreFor(5, 1)).toBe(0);
		expect(scoreFor(0, 0)).toBe(0);
		expect(scoreFor(0, 4)).toBe(100);
	});
});

describe('verdictFor', () => {
	it('has a word for every score', () => {
		for (const score of [0, 30, 50, 75, 88, 95, 100]) expect(verdictFor(score)).not.toBe('');
	});
});
