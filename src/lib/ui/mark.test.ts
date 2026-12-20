import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { HOME, LINKS, Mark, outlines, type Arrival, type Idle } from '#lib/ui/mark.ts';

/*
 * src/lib/ui/Logo.svelte draws the mark standing still, and src/lib/ui/mark.ts
 * moves it. These keep the two agreeing on what the mark is, and check that
 * whatever the mark does, it ends up as drawn.
 */

// Read from the project's root, where the tests run.
const logo = readFileSync('src/lib/ui/Logo.svelte', 'utf8');

const ARRIVALS: Arrival[] = ['gather', 'dock', 'bud', 'pop'];
const IDLE: Idle[] = ['drift', 'breathe', 'signal', 'visit'];

/** Lets a mark run for a while, sixty frames to the second. Returns how many frames were still. */
function play(mark: Mark, seconds: number, each?: () => void): number {
	let still = 0;
	for (let frame = 0; frame < seconds * 60; frame++) {
		if (!mark.tick(1 / 60)) still++;
		each?.();
	}
	return still;
}

/** The box around a path: left, top, right, bottom. */
function box(d: string): number[] {
	const numbers = (d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
	const xs = numbers.filter((_, i) => i % 2 === 0);
	const ys = numbers.filter((_, i) => i % 2 === 1);
	return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/** How far the accounts are from where they stand at rest, at most. */
const astray = (mark: Mark) =>
	Math.max(...HOME.map(([x, y], i) => Math.hypot(mark.X[i] - x, mark.Y[i] - y)));

describe('the mark at rest', () => {
	it('has its accounts where the logo draws them', () => {
		const drawn = [...logo.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)"/g)].map(([, x, y]) => [
			Number(x),
			Number(y)
		]);

		expect(drawn).toEqual(HOME.map(([x, y]) => [x, y]));
		// Nine follows inside a community, five across.
		expect(LINKS.filter(([u, v]) => HOME[u][2] === HOME[v][2])).toHaveLength(9);
		expect(LINKS.filter(([u, v]) => HOME[u][2] !== HOME[v][2])).toHaveLength(5);
	});

	it('works out the outlines the logo draws', () => {
		const drawn = [...logo.matchAll(/class="hull"\s+d="([^"]+)"/g)].map(([, d]) => d);
		const mark = new Mark();
		const worked = outlines(mark.X, mark.Y, mark.W, mark.reach, 2.5);

		expect(drawn).toHaveLength(3);
		for (let k = 0; k < 3; k++) {
			const [a, b] = [box(worked[k]), box(drawn[k])];
			const off = Math.max(...a.map((edge, i) => Math.abs(edge - b[i])));
			// The mark is 88 units across, so this is within a hundredth of its width or so.
			expect(off).toBeLessThan(1.2);
		}
	});
});

describe('arriving', () => {
	it.each(ARRIVALS)('by %s ends with the mark as drawn', (kind) => {
		for (const seed of [1, 2, 3, 4, 5]) {
			const mark = new Mark({ arrive: [kind] }, seed);
			mark.arrive();
			expect(mark.now.arrive).toBe(kind);

			play(mark, 6);
			expect(mark.plan).toBeNull();
			expect(astray(mark)).toBeLessThan(0.05);
			expect([...mark.size, ...mark.open, ...mark.grow].every((part) => part === 1)).toBe(true);
			expect([...mark.reach].every((reach) => Math.abs(reach - 1) < 0.001)).toBe(true);
		}
	});

	it('plays the same visit again from the same seed, and another from another', () => {
		const habits = { arrive: ARRIVALS };
		const at = (seed: number) => {
			const mark = new Mark(habits, seed);
			mark.visit(seed);
			play(mark, 0.4);
			return [mark.now.arrive, ...mark.X, ...mark.Y, ...mark.size].join(' ');
		};
		const visits = Array.from({ length: 24 }, (_, seed) => at(seed + 1));

		expect(at(7)).toBe(at(7));
		expect(new Set(visits).size).toBe(visits.length);
		expect(new Set(visits.map((visit) => visit.split(' ')[0]))).toEqual(new Set(ARRIVALS));
	});

	it('keeps clear of the side it is told to', () => {
		// 0 is to the right. Nothing may start within 1.2 radians of it.
		const limit = Math.cos(1.2) + 0.001;
		for (let seed = 1; seed <= 40; seed++) {
			const mark = new Mark({ arrive: ['gather'], away: 0 }, seed);
			mark.arrive();
			const sideways = HOME.map(([x, y], i) => {
				const [dx, dy] = [mark.X[i] - x, mark.Y[i] - y];
				return dx / Math.hypot(dx, dy);
			});

			expect(Math.max(...sideways)).toBeLessThan(limit);
		}
	});
});

describe('at rest', () => {
	it('takes turns, with quiet between, and never the same thing twice running', () => {
		const mark = new Mark({ rest: IDLE, turns: true }, 11);
		// This is about what it chooses to do and when, so the drawing is left out.
		mark.draw = () => {};
		const turns: string[] = [];
		let last = '';
		const still = play(mark, 400, () => {
			const now = mark.now.rest.split(' + ')[0];
			if (now && now !== last) turns.push(now);
			last = now;
		});

		expect(new Set(turns)).toEqual(new Set(IDLE));
		expect(turns.some((turn, i) => turn === turns[i - 1])).toBe(false);
		// Quiet is most of the point: nothing is worked out while nothing happens.
		expect(still).toBeGreaterThan(60 * 60);
		expect(astray(mark)).toBeLessThan(8);
	});

	it('brings a visiting account home to its own community', () => {
		const mark = new Mark({ rest: ['visit'] }, 5);
		mark.draw = () => {};
		const home = [...mark.W];
		let was = false;
		let trips = 0;
		let furthest = 0;
		play(mark, 60, () => {
			const away = mark.trip !== null;
			if (away) {
				const { mover, host } = mark.trip!;
				furthest = Math.max(furthest, mark.W[mover * 3 + HOME[host][2]]);
			}
			if (was && !away) {
				trips++;
				expect([...mark.W]).toEqual(home);
			}
			was = away;
		});

		expect(trips).toBeGreaterThan(3);
		// While it is away it belongs to the community it is visiting.
		expect(furthest).toBe(1);
	});

	it('settles after being pointed at and pressed', () => {
		const mark = new Mark(
			{ point: ['lean', 'shy', 'spread'], press: ['ripple', 'squeeze', 'signal'] },
			3
		);
		const answers = new Set<string>();
		for (let round = 0; round < 12; round++) {
			mark.point([70, 30], true, false);
			play(mark, 0.5);
			expect(astray(mark)).toBeGreaterThan(1);
			mark.press([70, 30], true);
			play(mark, 0.3);
			mark.point(null, false, false);
			answers.add(mark.now.point).add(mark.now.press);
			play(mark, 6);
			expect(astray(mark)).toBeLessThan(0.05);
		}

		expect(answers).toEqual(new Set(['lean', 'shy', 'spread', 'ripple', 'squeeze', 'signal']));
	});
});

describe('waiting', () => {
	/** The community standing furthest from where it is drawn. */
	const out = (mark: Mark) => {
		const far = [0, 1, 2].map((k) => {
			const own = HOME.map((_, i) => i).filter((i) => HOME[i][2] === k);
			return (
				own.reduce(
					(sum, i) => sum + Math.hypot(mark.X[i] - HOME[i][0], mark.Y[i] - HOME[i][1]),
					0
				) / own.length
			);
		});
		return far.indexOf(Math.max(...far));
	};

	it('goes round the communities by turns, the same way all the while', () => {
		for (const seed of [1, 2, 3, 4, 5, 6]) {
			const mark = new Mark({}, seed);
			mark.draw = () => {};
			mark.wait(true, true);
			// The first turn starts from a standstill, so the count begins once it is under way.
			play(mark, 1);
			const turns: number[] = [];
			const still = play(mark, 8, () => {
				const k = out(mark);
				if (k !== turns.at(-1)) turns.push(k);
			});

			// It never stops while there is something to wait for.
			expect(still).toBe(0);
			expect(new Set(turns)).toEqual(new Set([0, 1, 2]));
			expect(turns.length).toBeGreaterThan(12);
			const way = (mark.round.way + 3) % 3;
			expect(turns.every((k, i) => i === 0 || (k - turns[i - 1] + 3) % 3 === way)).toBe(true);
			// Nobody strays far: the mark is still the mark.
			expect(astray(mark)).toBeLessThan(9);
		}
	});

	it('draws which way round, and who goes first, from the seed', () => {
		const marks = Array.from({ length: 40 }, (_, seed) => {
			const mark = new Mark({}, seed + 1);
			mark.wait(true);
			return mark.round;
		});

		expect(new Set(marks.map((round) => round.way))).toEqual(new Set([-1, 1]));
		expect(new Set(marks.map((round) => round.first))).toEqual(new Set([0, 1, 2]));
	});

	it('lights every account once when the wait is over, and ends up as drawn', () => {
		const mark = new Mark({}, 9);
		mark.draw = () => {};
		mark.wait(true, true);
		play(mark, 3);
		mark.wait(false);

		expect([...mark.blink].every((lit) => lit === 1)).toBe(true);
		play(mark, 5);
		expect(astray(mark)).toBeLessThan(0.05);
		expect([...mark.reach].every((reach) => Math.abs(reach - 1) < 0.001)).toBe(true);
		expect([...mark.blink].every((lit) => lit === 0)).toBe(true);
		// With nothing left to do it works nothing out.
		expect(mark.tick(1 / 60)).toBe(false);
	});

	it('lets a wait that was over at once pass without a sign', () => {
		const mark = new Mark({}, 9);
		mark.draw = () => {};
		mark.wait(true);
		play(mark, 0.05);
		mark.wait(false);

		expect([...mark.blink].every((lit) => lit === 0)).toBe(true);
		play(mark, 3);
		expect(astray(mark)).toBeLessThan(0.05);
	});

	it('finishes arriving before it starts to wait', () => {
		const mark = new Mark({ arrive: ['pop'] }, 2);
		mark.draw = () => {};
		mark.wait(true);
		mark.arrive();
		play(mark, 0.5);

		expect(mark.plan).not.toBeNull();
		expect(mark.level.wait).toBe(0);
		play(mark, 8);
		expect(mark.plan).toBeNull();
		expect(mark.level.wait).toBeGreaterThan(0.95);
	});

	it('begins nothing else while it waits', () => {
		const mark = new Mark({ rest: IDLE, turns: true }, 11);
		mark.draw = () => {};
		mark.wait(true, true);
		play(mark, 60);

		expect(mark.act).toBeNull();
		expect(mark.trip).toBeNull();
		expect(mark.hop).toBeNull();
	});
});
