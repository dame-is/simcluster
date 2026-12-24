import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	CUT,
	HOME,
	LINKS,
	Mark,
	OUTWARD,
	PART,
	run,
	type Arrival,
	type Elsewhere,
	type Idle
} from '#lib/ui/mark.ts';
import { outlines } from '#lib/ui/outlines.ts';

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
		// Ten follows inside a community, five across.
		expect(LINKS.filter(([u, v]) => HOME[u][2] === HOME[v][2])).toHaveLength(10);
		expect(LINKS.filter(([u, v]) => HOME[u][2] !== HOME[v][2])).toHaveLength(5);
	});

	it('spells an S and a C in follows cut heavier than the rest inside them', () => {
		const heavy = Math.max(...CUT.map(([wide]) => wide));
		const letter = (k: number) =>
			LINKS.filter(([u, v], l) => HOME[u][2] === k && HOME[v][2] === k && CUT[l][0] === heavy);
		// Each letter is four accounts joined in a row, one after the next.
		const row = (links: [number, number][]) =>
			links.every(([u, v], n) => v === u + 1 && (n === 0 || u === links[n - 1][1]));

		for (const k of [0, 1]) {
			expect(letter(k)).toHaveLength(3);
			expect(row(letter(k))).toBe(true);
		}
		// S: across to the left, down to the right, across to the left again.
		const [s0, s1, s2, s3] = [0, 1, 2, 3].map((i) => HOME[letter(0)[0][0] + i]);
		expect([s1[0] < s0[0], s2[0] > s1[0], s3[0] < s2[0]]).toEqual([true, true, true]);
		expect([s1[1], s2[1], s3[1]].every((y, n) => y > [s0, s1, s2][n][1])).toBe(true);
		// C: in from the right, down the left side, out to the right.
		const [c0, c1, c2, c3] = [0, 1, 2, 3].map((i) => HOME[letter(1)[0][0] + i]);
		expect([c1[0] < c0[0], c3[0] > c2[0]]).toEqual([true, true]);
		expect(Math.abs(c2[0] - c1[0])).toBeLessThan(3);
		expect(c2[1]).toBeGreaterThan(c1[1]);

		// The lighter follows, and the least any follow may be on the page, stay under the letters.
		for (const [wide, least] of CUT) {
			expect(least).toBeLessThan(wide);
			if (wide < heavy) expect(wide).toBeLessThan(heavy / 2);
		}
	});

	it('gives each part of a community its own way out', () => {
		// The third community stands in two places, so there is one part more than communities.
		expect(new Set(PART).size).toBe(OUTWARD.length);
		expect(OUTWARD).toHaveLength(4);
		for (const [u, v] of LINKS) {
			if (HOME[u][2] === HOME[v][2]) expect(PART[u]).toBe(PART[v]);
			else expect(PART[u]).not.toBe(PART[v]);
		}
		// Out means away from the middle of the mark, for every account of the part.
		HOME.forEach(([x, y], i) => {
			const [ox, oy] = OUTWARD[PART[i]];
			expect((x - 49) * ox + (y - 49) * oy).toBeGreaterThan(0);
		});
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

/** Something to draw on that only remembers what it was told, and how often. */
function page() {
	const kept = new Map<string, { told: Map<string, string> }[]>();
	let written = 0;
	const part = () => {
		const told = new Map<string, string>();
		return {
			told,
			setAttribute: (name: string, value: string) => {
				written++;
				told.set(name, value);
			}
		};
	};
	const svg = {
		querySelectorAll(selector: string) {
			if (!kept.has(selector)) kept.set(selector, Array.from({ length: LINKS.length }, part));
			return kept.get(selector)!;
		}
	};
	const parts = (selector: string) => kept.get(selector)!;
	const widths = (selector: string) =>
		parts(selector).map((path) => Number(path.told.get('stroke-width')));
	/**
	 * What would be seen of it. A circle of no size is nowhere and a cut of no
	 * width follows no line, whatever either was last told.
	 */
	const shown = () =>
		[...kept].flatMap(([selector, list]) =>
			list.map(({ told }, at) => {
				const size = told.get('r');
				const wide = told.get('stroke-width');
				const what =
					size !== undefined
						? size === '0'
							? 'no size'
							: `${told.get('cx')} ${told.get('cy')} ${size}`
						: wide === '0'
							? 'no width'
							: `${told.get('d')} ${wide ?? ''}`;
				return `${selector} ${at}: ${what}`;
			})
		);
	return { svg: svg as unknown as SVGSVGElement, widths, parts, shown, written: () => written };
}

describe('drawing', () => {
	it('cuts each follow twice, as wide as it is drawn and at the least it may be', () => {
		const mark = new Mark();
		const { svg, widths } = page();
		mark.attach(svg);
		mark.draw();
		const within = LINKS.map(([u, v]) => (HOME[u][2] === HOME[v][2] ? 1 : 0));

		expect(widths('.cuts path')).toEqual(CUT.map(([wide], l) => wide * within[l]));
		expect(widths('.least path')).toEqual(CUT.map(([, least], l) => least * within[l]));
	});

	it('cuts a follow across two communities while one end is visiting the other', () => {
		const mark = new Mark({ rest: ['visit'] }, 5);
		const { svg, widths } = page();
		mark.attach(svg);
		let widest = 0;
		let narrowest = Infinity;
		play(mark, 12, () => {
			if (!mark.trip) return;
			const { mover, host } = mark.trip;
			const l = LINKS.findIndex(
				([u, v]) => (u === mover && v === host) || (u === host && v === mover)
			);
			widest = Math.max(widest, widths('.cuts path')[l]);
			// What the visitor follows at home is let go for as long as it is away.
			const own = LINKS.findIndex(
				([u, v], at) => at !== l && (u === mover || v === mover) && HOME[u][2] === HOME[v][2]
			);
			if (own >= 0) narrowest = Math.min(narrowest, widths('.least path')[own]);
		});

		expect(widest).toBe(CUT[0][0]);
		expect(narrowest).toBe(0);
	});

	it('writes only what has changed', () => {
		const mark = new Mark();
		const { svg, written } = page();
		mark.attach(svg);
		mark.draw();
		const first = written();
		mark.draw();

		expect(first).toBeGreaterThan(50);
		expect(written()).toBe(first);

		// One account a little way off: its hole, its follows and the outlines, and nothing else.
		mark.X[9] += 3;
		mark.draw();
		expect(written() - first).toBeGreaterThan(3);
		expect(written() - first).toBeLessThan(16);
	});

	it('leaves what cannot be seen as it was until it can be', () => {
		const mark = new Mark();
		const { svg, parts } = page();
		mark.attach(svg);
		mark.draw();
		const across = LINKS.map((_, l) => l).filter(
			(l) => HOME[LINKS[l][0]][2] !== HOME[LINKS[l][1]][2]
		);

		// A follow between two communities is cut out of neither, so the line it follows is not written.
		for (const l of across) {
			expect(parts('.cuts path')[l].told.get('stroke-width')).toBe('0');
			expect(parts('.cuts path')[l].told.has('d')).toBe(false);
			expect(parts('.least path')[l].told.has('d')).toBe(false);
		}
		// Nothing has reached an account, so its dot has no size and is put nowhere.
		const dot = parts('.pulse circle:not(.bead)')[3];
		expect(dot.told.get('r')).toBe('0');
		expect(dot.told.has('cx')).toBe(false);

		mark.land(3);
		mark.blink[3] = 0.5;
		mark.draw();
		expect(Number(dot.told.get('r'))).toBeGreaterThan(0);
		expect([dot.told.get('cx'), dot.told.get('cy')]).toEqual([
			String(HOME[3][0]),
			String(HOME[3][1])
		]);
	});
});

describe('drawing with the outlines worked out elsewhere', () => {
	/** Somewhere else, standing in for the worker: it keeps what it is asked and answers when told to. */
	function later() {
		const jobs: {
			X: Float32Array;
			paths: () => string[];
			then: (paths: string[] | null) => void;
		}[] = [];
		const far: Elsewhere = (X, Y, W, reach, step, then) => {
			// A worker is sent a copy, so the mark moving on does not change what it was asked.
			const [x, y, w, r] = [X, Y, W, reach].map((one) => one.slice());
			jobs.push({ X: x, paths: () => outlines(x, y, w, r, step), then });
			return true;
		};
		/** Answer the one asked longest ago, with its outlines or with word that they are not coming. */
		const answer = (coming = true) => {
			const job = jobs.shift();
			job?.then(coming ? job.paths() : null);
		};
		return { far, jobs, answer };
	}

	/** Two marks that do the same things: one draws here, the other asks elsewhere. */
	function pair() {
		const [here, there] = [1, 2].map(
			() => new Mark({ arrive: ['gather'], rest: ['drift', 'visit', 'signal'] }, 7)
		);
		const [a, b] = [page(), page()];
		here.attach(a.svg);
		there.attach(b.svg);
		const worker = later();
		there.far = worker.far;
		here.arrive();
		there.arrive();
		return { here, there, a, b, worker };
	}

	it('draws what it would have drawn here', () => {
		const { here, there, a, b, worker } = pair();
		for (let frame = 0; frame < 600; frame++) {
			here.tick(1 / 60);
			there.tick(1 / 60);
			worker.answer();
			there.settle();
			if (frame % 20 === 0) expect(b.shown()).toEqual(a.shown());
		}

		expect(b.shown()).toEqual(a.shown());
		// Without doing the sums here: not once in ten seconds.
		expect(there.far).toBe(worker.far);
	});

	it('writes nothing until the outlines are back, then the whole drawing', () => {
		const { there, b, worker } = pair();
		const before = b.written();
		there.tick(1 / 60);

		expect(b.written()).toBe(before);
		expect(worker.jobs).toHaveLength(1);

		worker.answer();
		// It waits for whatever keeps the mark going to come round, so every mark is written in one frame.
		expect(b.written()).toBe(before);
		there.settle();
		expect(b.written()).toBeGreaterThan(before + 20);
	});

	it('asks for one drawing at a time, and shows a true frame of an earlier moment when the answer is slow', () => {
		const { here, there, a, b, worker } = pair();
		const frames: string[] = [];
		for (let frame = 0; frame < 300; frame++) {
			here.tick(1 / 60);
			there.tick(1 / 60);
			frames.push(a.shown().join('\n'));
			expect(worker.jobs.length).toBeLessThanOrEqual(1);
			// An answer every third frame.
			if (frame % 3 === 2) worker.answer();
			there.settle();
			if (frame > 3) expect(frames.slice(-6)).toContain(b.shown().join('\n'));
		}

		// Once it is all back, it is where the other is.
		worker.answer();
		there.settle();
		worker.answer();
		there.settle();
		expect(b.shown()).toEqual(a.shown());
		// What it asked for last was the mark as it had become.
		expect(worker.jobs).toHaveLength(0);
	});

	it('stops asking when nothing comes back, and draws here', () => {
		const { here, there, a, b, worker } = pair();
		for (let frame = 0; frame < 30; frame++) {
			here.tick(1 / 60);
			there.tick(1 / 60);
			there.settle();
		}
		// Half a second is not long: something slow may still be at it.
		expect(there.far).toBe(worker.far);
		for (let frame = 0; frame < 40; frame++) {
			here.tick(1 / 60);
			there.tick(1 / 60);
			there.settle();
		}

		expect(there.far).toBeNull();
		expect(worker.jobs).toHaveLength(1);
		expect(b.shown()).toEqual(a.shown());

		// What it had asked for turns up after all, and is not used.
		worker.answer();
		there.settle();
		expect(b.shown()).toEqual(a.shown());
	});

	it('draws here when it is told the outlines are not coming', () => {
		const { here, there, a, b, worker } = pair();
		here.tick(1 / 60);
		there.tick(1 / 60);
		worker.answer(false);

		expect(there.far).toBeNull();
		expect(b.shown()).toEqual(a.shown());

		play(here, 2);
		play(there, 2);
		expect(b.shown()).toEqual(a.shown());
	});

	it('does not undo a drawing made at once with outlines that were still on their way', () => {
		const { there, b, worker } = pair();
		there.tick(1 / 60);
		there.rest();
		there.draw();
		const drawn = b.shown();
		worker.answer();
		there.settle();

		expect(b.shown()).toEqual(drawn);
		expect(there.back).toBeNull();
	});

	it('draws here when what it asks does not take the work on', () => {
		const { here, there, a, b } = pair();
		let asked = 0;
		there.far = () => {
			asked++;
			return false;
		};
		play(here, 1);
		play(there, 1);

		expect(asked).toBeGreaterThan(30);
		expect(b.shown()).toEqual(a.shown());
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

describe('keeping it going', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	/** Runs a mark on a pretend screen. What comes back shows so many frames, and says how many were drawn. */
	function show(mark: Mark, rate: number): (frames: number) => number {
		let now = 0;
		let drawn = 0;
		let next: FrameRequestCallback | undefined;
		vi.spyOn(performance, 'now').mockImplementation(() => now);
		vi.stubGlobal('requestAnimationFrame', (step: FrameRequestCallback) => ((next = step), 1));
		mark.draw = () => void drawn++;
		run(mark);
		return (frames) => {
			drawn = 0;
			for (let i = 0; i < frames; i++) {
				now += 1000 / rate;
				next?.(now);
			}
			return drawn;
		};
	}

	it('draws a slow thing about thirty times a second, however fast the screen is', () => {
		for (const rate of [60, 120, 144]) {
			const frames = show(new Mark({ rest: ['drift'] }, 1), rate);
			frames(rate);

			const drawn = frames(rate * 4) / 4;
			expect(drawn).toBeGreaterThan(25);
			expect(drawn).toBeLessThan(38);
		}
	});

	it('draws every frame while it arrives, waits, signals or answers someone', () => {
		const mark = new Mark({ arrive: ['pop'], rest: ['drift'], point: ['lean'] }, 1);
		const frames = show(mark, 60);
		mark.arrive();
		expect(frames(60)).toBe(60);

		frames(600);
		expect(frames(60)).toBe(30);
		mark.point([70, 30], true, false);
		expect(frames(60)).toBe(60);
		mark.point(null, false, false);
		// Springing back is quick as well, once it has begun.
		expect(frames(6)).toBeGreaterThanOrEqual(5);

		frames(600);
		mark.startHop();
		expect(frames(20)).toBe(20);

		frames(600);
		mark.wait(true);
		expect(frames(60)).toBe(60);
	});

	it('writes outlines that have come back with its next frame, and comes round for them when it was asleep', () => {
		const mark = new Mark({}, 1);
		const { svg, written } = page();
		mark.attach(svg);
		const jobs: (() => void)[] = [];
		mark.far = (X, Y, W, reach, step, then) => {
			const [x, y, w, r] = [X, Y, W, reach].map((one) => one.slice());
			jobs.push(() => then(outlines(x, y, w, r, step)));
			return true;
		};
		let now = 0;
		let next: FrameRequestCallback | undefined;
		vi.spyOn(performance, 'now').mockImplementation(() => now);
		vi.stubGlobal('requestAnimationFrame', (step: FrameRequestCallback) => ((next = step), 1));
		vi.stubGlobal('cancelAnimationFrame', () => (next = undefined));
		const frame = () => {
			now += 1000 / 60;
			const step = next;
			next = undefined;
			step?.(now);
		};
		const before = written();
		const stop = run(mark);

		// Its first frame asks, and with nothing else to do it is soon asleep.
		for (let n = 0; n < 5 && next; n++) frame();
		expect(jobs).toHaveLength(1);
		expect(next).toBeUndefined();
		expect(written()).toBe(before);

		// The answer wakes it, and is written when the screen next comes round.
		jobs.shift()?.();
		expect(written()).toBe(before);
		expect(next).toBeDefined();
		frame();
		expect(written()).toBeGreaterThan(before + 20);
		stop();
	});

	it('goes the same way at the same pace, however often it is drawn', () => {
		const [often, less] = [1, 1].map((seed) => new Mark({ rest: ['drift', 'breathe'] }, seed));
		Object.defineProperty(often, 'gentle', { value: false });
		show(often, 60)(601);
		show(less, 60)(601);

		expect(less.t).toBeCloseTo(often.t, 1);
		for (let i = 0; i < HOME.length; i++) {
			expect(Math.hypot(less.X[i] - often.X[i], less.Y[i] - often.Y[i])).toBeLessThan(0.2);
			expect(Math.abs(less.reach[i] - often.reach[i])).toBeLessThan(0.01);
		}
	});
});
