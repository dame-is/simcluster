import { describe, expect, it } from 'vitest';
import { CELL, FLOOR, ROOMS } from '#lib/rooms.ts';
import {
	enter,
	fill,
	nearestOf,
	newCrowd,
	PACES,
	remove,
	seeOff,
	step,
	wanted,
	type Crowd,
	type Walker
} from './crowd.ts';
import { cellAt, cellNear, lanesOf, middleOf, onEdge, seeded } from './roam.ts';

const home = lanesOf(FLOOR.cols, FLOOR.rows, [
	...ROOMS.map((room) => room.cells),
	FLOOR.centre,
	...FLOOR.halls
]);

const FRAME = 33;
const speed = (walker: Walker) => Math.hypot(walker.vx, walker.vy);
const apart = (a: { x: number; y: number }, b: { x: number; y: number }) =>
	Math.hypot(a.x - b.x, a.y - b.y);
const inOne = (walker: Walker) =>
	walker.doing === 'gather' && !!walker.gathering?.members.includes(walker);

/** Let so many seconds pass, looking at the crowd after each frame. */
function pass(
	crowd: Crowd,
	seconds: number,
	rand: () => number,
	look: (now: number) => void = () => {}
) {
	for (let ms = 0; ms < seconds * 1000; ms += FRAME) {
		step(crowd, FRAME, rand);
		look(crowd.now);
	}
}

describe('fill', () => {
	it('puts as many on the floor as it is told, all in the gaps', () => {
		const crowd = newCrowd(home);
		expect(fill(crowd, 208, seeded(1))).toHaveLength(208);
		expect(crowd.walkers.size).toBe(208);
		for (const walker of crowd.walkers) expect(home.open[cellAt(home, walker)]).toBe(true);
	});

	it('has some gathered, some standing and some walking together from the start', () => {
		const crowd = newCrowd(home);
		const all = fill(crowd, 208, seeded(2));
		const doing = (what: Walker['doing']) => all.filter((walker) => walker.doing === what).length;
		expect(crowd.gatherings.size).toBeGreaterThan(5);
		expect(all.filter(inOne).length).toBeGreaterThan(30);
		expect(doing('stand')).toBeGreaterThan(10);
		expect(doing('follow')).toBeGreaterThan(3);
		expect(doing('walk')).toBeGreaterThan(60);
	});

	it('leaves nobody on top of anybody, for those who see them stand still', () => {
		const crowd = newCrowd(home);
		const all = fill(crowd, 208, seeded(3));
		const close = all.filter((a) => all.some((b) => a !== b && apart(a, b) < 3));
		expect(close.length).toBeLessThan(6);
	});

	it('does with few, or none', () => {
		expect(fill(newCrowd(home), 0, seeded(4))).toEqual([]);
		expect(fill(newCrowd(home), 1, seeded(4))).toHaveLength(1);
	});
});

describe('step', () => {
	it('keeps everyone in the gaps, and moves nobody in a jump', () => {
		const rand = seeded(5);
		const crowd = newCrowd(home);
		const all = fill(crowd, 208, rand);
		let before = all.map(({ x, y }) => ({ x, y }));
		let furthest = 0;
		let shut = 0;
		pass(crowd, 40, rand, () => {
			all.forEach((walker, i) => {
				furthest = Math.max(furthest, apart(walker, before[i]));
				if (!home.open[cellAt(home, walker)]) shut++;
			});
			before = all.map(({ x, y }) => ({ x, y }));
		});
		expect(shut).toBe(0);
		expect(furthest).toBeLessThan(6);
	});

	it('has them gather and part, over and over, and never most of them at once', () => {
		const rand = seeded(6);
		const crowd = newCrowd(home);
		const all = fill(crowd, 208, rand);
		const seen = new Set(crowd.gatherings);
		const joined = new Set<Walker>();
		const counts: number[] = [];
		pass(crowd, 100, rand, () => {
			for (const gathering of crowd.gatherings) seen.add(gathering);
			const there = all.filter(inOne);
			for (const walker of there) joined.add(walker);
			counts.push(there.length);
		});
		expect(seen.size).toBeGreaterThan(crowd.gatherings.size + 5);
		expect(joined.size).toBeGreaterThan(100);
		expect(Math.min(...counts)).toBeGreaterThan(15);
		expect(Math.max(...counts)).toBeLessThan(110);
	});

	it('has some hurry while others dawdle', () => {
		const crowd = newCrowd(home);
		const rand = seeded(7);
		const all = fill(crowd, 208, rand);
		pass(crowd, 2, rand);
		const speeds = all.filter((walker) => walker.doing === 'walk').map(speed);
		expect(speeds.filter((n) => n > PACES.stroll[1] + 5).length).toBeGreaterThan(3);
		expect(speeds.filter((n) => n < PACES.stroll[0]).length).toBeGreaterThan(10);
	});

	it('has everyone get somewhere in the end', () => {
		const crowd = newCrowd(home);
		const rand = seeded(8);
		const all = fill(crowd, 60, rand);
		const start = all.map(({ x, y }) => ({ x, y }));
		const furthest = all.map(() => 0);
		pass(crowd, 100, rand, () => {
			all.forEach((walker, i) => (furthest[i] = Math.max(furthest[i], apart(walker, start[i]))));
		});
		expect(Math.min(...furthest)).toBeGreaterThan(CELL);
	});

	it('goes no further for a long time away than for a slow frame', () => {
		const crowd = newCrowd(home);
		const rand = seeded(9);
		const [walker] = fill(crowd, 1, rand);
		const { x, y } = walker;
		step(crowd, 3_600_000, rand);
		expect(crowd.now).toBeCloseTo(0.1);
		expect(apart(walker, { x, y })).toBeLessThan(6);
	});
});

describe('a gathering', () => {
	/** A room's worth of open floor, with a few on it and a gathering among them. */
	function gathered(seed: number) {
		const rand = seeded(seed);
		const crowd = newCrowd(home);
		fill(crowd, 208, rand);
		const [gathering] = [...crowd.gatherings].sort((a, b) => b.members.length - a.members.length);
		return { crowd, gathering, rand };
	}

	it('stands round its middle, each with some room', () => {
		const { gathering } = gathered(10);
		expect(gathering.members.length).toBeGreaterThan(4);
		gathering.members.forEach((walker, i) => {
			expect(apart(walker, gathering)).toBeLessThan(CELL * 0.75);
			for (const other of gathering.members.slice(i + 1)) {
				expect(apart(walker, other)).toBeGreaterThan(4);
			}
		});
	});

	it('closes up when one of them is taken off the floor', () => {
		const { crowd, gathering } = gathered(11);
		const [gone, ...rest] = [...gathering.members];
		const spots = rest.map((walker) => walker.spot);
		remove(crowd, gone);
		expect(gone.gone).toBe(true);
		expect(crowd.walkers.has(gone)).toBe(false);
		expect(new Set(gathering.members)).toEqual(new Set(rest));
		expect(rest.map((walker) => walker.spot)).not.toEqual(spots);
	});

	it('is over once there is one left, who gives it a moment and goes', () => {
		const { crowd, gathering, rand } = gathered(12);
		const [last, ...rest] = [...gathering.members];
		// Nobody else is let in, and the last would have stayed.
		gathering.until = 0;
		last.until = Infinity;
		for (const walker of rest) remove(crowd, walker);
		for (const walker of [...gathering.coming]) remove(crowd, walker);
		step(crowd, FRAME, rand);
		expect(crowd.gatherings.has(gathering)).toBe(true);
		pass(crowd, 7, rand);
		expect(crowd.gatherings.has(gathering)).toBe(false);
		expect(last.gathering).not.toBe(gathering);
	});
});

describe('walking together', () => {
	it('keeps the two side by side, until one is gone', () => {
		const rand = seeded(13);
		const crowd = newCrowd(home);
		const all = fill(crowd, 208, rand);
		const friend = all.find((walker) => walker.doing === 'follow')!;
		const leader = friend.leader!;
		friend.until = Infinity;
		pass(crowd, 1, rand);
		expect(apart(friend, leader)).toBeLessThan(CELL);
		remove(crowd, leader);
		step(crowd, FRAME, rand);
		expect(friend.leader).toBeNull();
		expect(friend.doing).toBe('walk');
	});
});

describe('wanted', () => {
	it('is one gathering to so many, and none for two or three people', () => {
		expect(wanted(3)).toBe(0);
		expect(wanted(4)).toBe(1);
		expect(wanted(208)).toBe(15);
	});
});

describe('seeOff', () => {
	it('walks from where it is to the floor’s edge without stopping, and is gone there', () => {
		const rand = seeded(14);
		const crowd = newCrowd(home);
		const from = middleOf(home, cellNear(home, { x: 21.5 * CELL, y: 10 * CELL }));
		const walker = seeOff(crowd, from, rand);
		expect({ x: walker.x, y: walker.y }).toEqual(from);
		expect(walker.gone).toBe(false);
		let slowest = Infinity;
		pass(crowd, 25, rand, (now) => {
			if (now > 1 && !walker.gone) slowest = Math.min(slowest, speed(walker));
		});
		expect(walker.gone).toBe(true);
		expect(slowest).toBeGreaterThan(15);
		expect(onEdge(home, cellAt(home, walker))).toBe(true);
	});
});

describe('enter', () => {
	it('puts one somewhere in the cell it is given, about to go to the next', () => {
		const crowd = newCrowd(home);
		const walker = enter(crowd, 0, seeded(15));
		expect(cellAt(home, walker)).toBe(0);
		expect(walker.doing).toBe('walk');
		expect(walker.to).not.toBe(0);
	});
});

describe('nearestOf', () => {
	it('finds the one nearest a point, or none', () => {
		const points = [
			{ x: 0, y: 0 },
			{ x: 100, y: 50 }
		];
		expect(nearestOf(points, { x: 80, y: 80 })).toBe(1);
		expect(nearestOf(points, { x: 10, y: 0 })).toBe(0);
		expect(nearestOf([], { x: 0, y: 0 })).toBe(-1);
	});
});
