import { describe, expect, it } from 'vitest';
import {
	DAY_MS,
	MINUTE,
	dayLine,
	extremes,
	nearest,
	place,
	runsOf,
	sparkPaths,
	thinRuns,
	topOf,
	type Point
} from './spark.ts';

const NOW = Date.parse('2026-12-21T08:00:00Z');
const at = (minutesAgo: number, active: number): Point => ({
	at: NOW - minutesAgo * MINUTE,
	active
});

describe('dayLine', () => {
	it('keeps the samples of the last 24 hours, oldest first, and ends on the pulse', () => {
		const samples = [at(5, 96), at(24 * 60 + 5, 50), at(10, 90), at(24 * 60, 60)];
		const { points, span } = dayLine(samples, { at: NOW, active: 98 }, NOW);
		expect(span).toEqual({ from: NOW - DAY_MS, to: NOW });
		expect(points.map((p) => p.active)).toEqual([60, 90, 96, 98]);
	});

	it('leaves the pulse off when the last sample is as new as it', () => {
		const { points } = dayLine([at(5, 96), at(0, 97)], { at: NOW - MINUTE, active: 98 }, NOW);
		expect(points.map((p) => p.active)).toEqual([96, 97]);
	});

	it('is the pulse alone when there are no samples', () => {
		expect(dayLine([], { at: NOW, active: 98 }, NOW).points).toEqual([{ at: NOW, active: 98 }]);
		expect(dayLine([], null, NOW).points).toEqual([]);
	});
});

describe('runsOf', () => {
	it('breaks the line where samples are more than ten minutes apart', () => {
		const runs = runsOf([at(60, 1), at(55, 2), at(50, 3), at(30, 4), at(25, 5), at(15, 6)]);
		expect(runs.map((r) => r.map((p) => p.active))).toEqual([
			[1, 2, 3],
			[4, 5, 6]
		]);
	});
});

describe('sparkPaths', () => {
	const frame = { width: 100, height: 20, pad: 4 };
	const span = { from: NOW - 100 * MINUTE, to: NOW };

	it('draws nought at the foot and the peak at the top of what the pad leaves', () => {
		expect(place(at(100, 0), span, frame, 50)).toEqual({ x: 0, y: 20 });
		expect(place(at(0, 50), span, frame, 50)).toEqual({ x: 100, y: 4 });
		expect(topOf([at(1, 3), at(0, 7)])).toBe(7);
		expect(topOf([])).toBe(1);
	});

	it('draws each run of the line, and the wash under it down to the foot', () => {
		const points = [at(10, 50), at(5, 25), at(0, 50)];
		const { line, area } = sparkPaths(runsOf(points), span, frame, topOf(points));
		expect(line).toBe('M90 4L95 12L100 4');
		expect(area).toBe('M90 20L90 4L95 12L100 4L100 20Z');
	});

	it('leaves a gap empty, and gives a lone point enough line to show', () => {
		const points = [at(90, 10), at(30, 20), at(25, 20)];
		const { line } = sparkPaths(runsOf(points), span, frame, topOf(points));
		expect(line.match(/M/g)).toHaveLength(2);
		const lone = sparkPaths([[at(50, 10)]], span, frame, 10).line;
		expect(lone).toBe('M50 4L50.1 4');
	});
});

describe('thinRuns', () => {
	const every5 = (from: number, count: number) =>
		Array.from({ length: count }, (_, i) => at(from - i * 5, i));

	it('leaves a line that fits alone', () => {
		const points = every5(100, 10);
		expect(thinRuns(points, 20)).toEqual([points]);
	});

	it('keeps one sample in so many, and both ends of each run', () => {
		const points = every5(300, 10);
		const [run] = thinRuns(points, 4);
		expect(run.map((p) => p.active)).toEqual([0, 3, 6, 9]);
		const gapped = [...every5(300, 7), ...every5(200, 7)];
		const runs = thinRuns(gapped, 5);
		expect(runs.map((r) => r.map((p) => p.active))).toEqual([
			[0, 3, 6],
			[0, 3, 6]
		]);
	});
});

describe('extremes and nearest', () => {
	const points = [at(30, 80), at(25, 40), at(20, 120), at(15, 40), at(10, 120)];

	it('finds the first time the day was lowest and highest', () => {
		expect(extremes(points)).toEqual({ low: points[1], high: points[2] });
		expect(extremes([])).toBeNull();
	});

	it('finds the point nearest a moment, if one is near enough', () => {
		expect(nearest(points, NOW - 21 * MINUTE)).toBe(points[2]);
		expect(nearest(points, NOW - 60 * MINUTE)).toBeNull();
		expect(nearest([], NOW)).toBeNull();
	});
});
