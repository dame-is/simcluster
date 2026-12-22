import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CELL } from '#lib/rooms.ts';
import { SOURCES } from './sources.ts';
import {
	dateLabel,
	layout,
	MOMENTS,
	READ_ON,
	rulerSpan,
	sameWho,
	timeOf,
	timeOfX,
	xOfTime,
	YEAR_W,
	type Box
} from './timeline.ts';

const page = readFileSync(new URL('../../routes/about/+page.svelte', import.meta.url), 'utf8');

/** The markup of one section of the essay, from its opening tag to its close. */
function sectionOf(id: string): string {
	const start = page.indexOf(`<section id="${id}"`);
	if (start < 0) return '';
	return page.slice(start, page.indexOf('</section>', start));
}

const overlap = (a: Box, b: Box) =>
	a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe('the moments', () => {
	it('are in the order they happened, each with an id of its own', () => {
		const times = MOMENTS.map((m) => timeOf(m.on));
		expect(times).toEqual([...times].sort((a, b) => a - b));
		expect(new Set(MOMENTS.map((m) => m.id)).size).toBe(MOMENTS.length);
		expect(timeOf(READ_ON)).toBeGreaterThanOrEqual(times.at(-1)!);
	});

	it('cite only sources the page lists', () => {
		const keys = new Set<string>(SOURCES.map((s) => s.key));
		for (const m of MOMENTS) for (const key of m.sources) expect(keys, m.id).toContain(key);
	});

	it('can each be found in the section of the essay that tells them', () => {
		for (const m of MOMENTS) {
			const section = sectionOf(m.section);
			expect(section, `section ${m.section}`).not.toBe('');
			// Found by the first source it is cited by there, or marked in the essay where it has none.
			if (m.sources.length) {
				expect(section, m.id).toMatch(new RegExp(`cite\\(\\s*'${m.sources[0]}'\\s*\\)`));
			} else expect(section, m.id).toContain(`data-moment="${m.id}"`);
		}
	});

	it('show as much of their date as the page gives', () => {
		expect(dateLabel({ on: '2020-09-27', precision: 'day' })).toBe('27 Sep 2020');
		expect(dateLabel({ on: '2020-08-15', precision: 'month' })).toBe('Aug 2020');
		expect(dateLabel({ on: '2023-03-31', precision: 'year' })).toBe('2023');
		expect(dateLabel({ on: '2026-12-19', precision: 'day' }, true)).toBe('19 December 2026');
	});

	it('link someone’s moments to their others and to nobody else’s', () => {
		const drag = MOMENTS.find((m) => m.id === 'drag');
		const others = sameWho(MOMENTS, drag);
		expect(others.length).toBeGreaterThan(0);
		for (const m of others) expect(m.who).toBe('deepfates');
		expect(
			sameWho(
				MOMENTS,
				MOMENTS.find((m) => m.id === 'paper')
			)
		).toEqual([]);
	});
});

describe('the layout', () => {
	const at = layout();

	it('places every moment once, in order along the line', () => {
		expect(at.placed.map((p) => p.moment.id)).toEqual(MOMENTS.map((m) => m.id));
		const xs = at.days.map((d) => d.x);
		for (let i = 1; i < xs.length; i++) expect(xs[i]).toBeGreaterThan(xs[i - 1]);
	});

	it('stands every day on a line of the grid, and every tile on its cells', () => {
		for (const p of at.placed) {
			expect(p.x % CELL).toBe(0);
			for (const n of [p.box.x, p.box.y, p.box.w, p.box.h]) expect(Math.abs(n % CELL)).toBe(0);
		}
	});

	it('keeps tiles off the line and off one another', () => {
		for (const p of at.placed) {
			expect(p.box.y >= CELL || p.box.y + p.box.h <= -CELL, p.moment.id).toBe(true);
		}
		at.placed.forEach((a, i) => {
			for (const b of at.placed.slice(i + 1)) {
				expect(overlap(a.box, b.box), `${a.moment.id} and ${b.moment.id}`).toBe(false);
			}
		});
	});

	it('runs no day’s stem through another day’s tile', () => {
		for (const day of at.days) {
			const stems = [
				{ x: day.x - 1, y: -day.up, w: 2, h: day.up },
				{ x: day.x - 1, y: 0, w: 2, h: day.down }
			];
			for (const p of at.placed) {
				if (p.x === day.x) continue;
				for (const stem of stems) {
					expect(overlap(stem, p.box), `${day.on} and ${p.moment.id}`).toBe(false);
				}
			}
		}
	});

	it('keeps the cuts and the years clear of the days and of each other', () => {
		const marks = [
			...at.cuts.map((c) => ({ from: c.from, to: c.to })),
			...at.years.map((y) => ({ from: y.x, to: y.x + YEAR_W * CELL }))
		];
		for (const mark of marks) {
			for (const day of at.days) {
				expect(day.x < mark.from || day.x > mark.to, day.on).toBe(true);
			}
		}
		marks.forEach((a, i) => {
			for (const b of marks.slice(i + 1)) expect(a.to <= b.from || b.to <= a.from).toBe(true);
		});
	});

	it('cuts out the long stretches and writes each year once, where it comes back', () => {
		expect(at.cuts.length).toBeGreaterThan(0);
		const written = at.years.map((y) => y.year);
		expect(new Set(written).size).toBe(written.length);
		expect(written[0]).toBe(Number(MOMENTS[0].on.slice(0, 4)));
		// One more year than cuts: the first stretch has its year too.
		expect(written.length).toBe(at.cuts.length + 1);
	});

	it('holds everything inside the canvas', () => {
		const { world } = at;
		for (const p of at.placed) {
			expect(p.box.x).toBeGreaterThan(world.x);
			expect(p.box.y).toBeGreaterThan(world.y);
			expect(p.box.x + p.box.w).toBeLessThan(world.x + world.w);
			expect(p.box.y + p.box.h).toBeLessThan(world.y + world.h);
		}
		expect(at.end).toBeLessThan(world.x + world.w);
	});

	it('goes from a date to the line and back', () => {
		for (const day of at.days) expect(xOfTime(at, timeOf(day.on))).toBe(day.x);
		const { from, to } = rulerSpan();
		let last = -Infinity;
		for (let time = from; time <= to; time += 7 * 86_400_000) {
			const x = xOfTime(at, time);
			expect(x).toBeGreaterThanOrEqual(last);
			last = x;
		}
		for (const x of [0, 500, 1234, at.end - 1]) {
			expect(xOfTime(at, timeOfX(at, x))).toBeCloseTo(x, 3);
		}
	});

	it('ends later than its last day, even when that is the day the sources were read', () => {
		const onTheDay = layout([...MOMENTS, { ...MOMENTS.at(-1)!, id: 'read', on: READ_ON }]);
		const [last, end] = onTheDay.knots.slice(-2);
		expect(last.time).toBe(timeOf(READ_ON));
		expect(end.time).toBeGreaterThan(last.time);
		expect(end.x).toBeGreaterThan(last.x);
	});
});
