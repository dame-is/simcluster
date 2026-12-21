import { describe, expect, it } from 'vitest';
import { CELL, FLOOR, ROOMS } from '#lib/rooms.ts';
import {
	catchUp,
	exits,
	lanesOf,
	middleOf,
	nearestOf,
	onEdge,
	onward,
	openCells,
	PACE,
	seeded,
	setOff,
	SIDE,
	whereAt,
	type Roamer
} from './roam.ts';

/*
 * A small floor, five by four, with one room in it:
 *
 *   . . . . .
 *   . # # . .
 *   . # # . .
 *   . . . . .
 */
const small = lanesOf(5, 4, [{ x: 1, y: 1, w: 2, h: 2 }]);
const at = (c: number, r: number) => r * 5 + c;

/** A random source that gives the same number every time. */
const always = (n: number) => () => n;

const walking = (from: number, to: number, start = 0): Roamer => ({
	from,
	to,
	start,
	leg: 1000,
	rest: 0,
	pace: 1000,
	dx: 0,
	dy: 0
});

describe('lanesOf', () => {
	it('shuts the cells under what is taken and leaves the rest open', () => {
		expect(openCells(small)).toHaveLength(20 - 4);
		expect(small.open[at(1, 1)]).toBe(false);
		expect(small.open[at(2, 2)]).toBe(false);
		expect(small.open[at(3, 1)]).toBe(true);
	});

	it('ignores what lies past the floor', () => {
		const lanes = lanesOf(3, 3, [{ x: 2, y: 2, w: 4, h: 4 }]);
		expect(openCells(lanes)).toHaveLength(8);
	});

	it('leaves Home a way round between every room, and none through the halls or the mark', () => {
		const home = lanesOf(FLOOR.cols, FLOOR.rows, [
			...ROOMS.map((room) => room.cells),
			FLOOR.centre,
			...FLOOR.halls
		]);
		const open = openCells(home);
		const hall = FLOOR.halls[0];
		expect(home.open[hall.y * FLOOR.cols + hall.x]).toBe(false);
		expect(home.open[FLOOR.centre.y * FLOOR.cols + FLOOR.centre.x]).toBe(false);
		// Every open cell can be walked to from every other.
		const seen = new Set([open[0]]);
		const queue = [open[0]];
		while (queue.length) {
			for (const next of exits(home, queue.shift()!)) {
				if (!seen.has(next)) [seen.add(next), queue.push(next)];
			}
		}
		expect(seen.size).toBe(open.length);
	});
});

describe('exits', () => {
	it('gives the open cells next to one, above, right, below and left', () => {
		expect(exits(small, at(0, 0))).toEqual([at(1, 0), at(0, 1)]);
		expect(exits(small, at(3, 1))).toEqual([at(3, 0), at(4, 1), at(3, 2)]);
	});

	it('does not wrap round the floor’s sides', () => {
		expect(exits(small, at(4, 1))).not.toContain(at(0, 2));
		expect(exits(small, at(0, 2))).not.toContain(at(4, 1));
	});
});

describe('onEdge', () => {
	it('is true for the floor’s outer ring only', () => {
		expect(onEdge(small, at(0, 2))).toBe(true);
		expect(onEdge(small, at(4, 3))).toBe(true);
		expect(onEdge(small, at(3, 1))).toBe(false);
	});
});

describe('middleOf', () => {
	it('is the middle of a cell inside the floor', () => {
		expect(middleOf(small, at(3, 1))).toEqual({ x: 3.5 * CELL, y: 1.5 * CELL });
	});

	it('is drawn in towards the rooms on the floor’s edge', () => {
		expect(middleOf(small, at(0, 0))).toEqual({ x: 0.7 * CELL, y: 0.7 * CELL });
		expect(middleOf(small, at(4, 3))).toEqual({ x: 4.3 * CELL, y: 3.3 * CELL });
	});
});

describe('setOff', () => {
	it('heads for an open cell next to where it starts, at a pace in range, near the lane’s middle', () => {
		const rand = seeded(1);
		for (let n = 0; n < 50; n++) {
			const roamer = setOff(small, at(3, 1), 500, rand);
			expect(exits(small, at(3, 1))).toContain(roamer.to);
			expect(roamer.start).toBe(500);
			expect(roamer.pace).toBeGreaterThanOrEqual(PACE[0]);
			expect(roamer.pace).toBeLessThanOrEqual(PACE[1]);
			expect(Math.abs(roamer.dx)).toBeLessThanOrEqual(SIDE);
			expect(Math.abs(roamer.dy)).toBeLessThanOrEqual(SIDE);
		}
	});

	it('stands where it is in a cell with no way out', () => {
		const shut = lanesOf(3, 3, [
			{ x: 1, y: 0, w: 1, h: 1 },
			{ x: 0, y: 1, w: 1, h: 1 },
			{ x: 2, y: 1, w: 1, h: 1 },
			{ x: 1, y: 2, w: 1, h: 1 }
		]);
		expect(setOff(shut, 4, 0, seeded(2)).to).toBe(4);
	});
});

describe('onward', () => {
	it('keeps on the way it was going, when it can and chooses to', () => {
		const next = onward(small, walking(at(0, 0), at(1, 0)), always(0));
		expect(next.from).toBe(at(1, 0));
		expect(next.to).toBe(at(2, 0));
		expect(next.start).toBe(1000);
	});

	it('turns, rather than going back, where it cannot go on', () => {
		// Along the top to the corner: the only way not back is down.
		const next = onward(small, walking(at(3, 0), at(4, 0)), always(0));
		expect(next.to).toBe(at(4, 1));
	});

	it('goes back the way it came only at a dead end', () => {
		const lane = lanesOf(3, 1, []);
		const next = onward(lane, walking(1, 2), always(0.99));
		expect(next.to).toBe(1);
	});

	it('sometimes stops a while at a cell, and always sets off at the end of the last leg and stop', () => {
		const stops = onward(small, walking(at(0, 0), at(1, 0)), always(0.05));
		expect(stops.rest).toBeGreaterThan(0);
		const after = onward(small, stops, always(0.5));
		expect(after.start).toBe(stops.start + stops.leg + stops.rest);
	});
});

describe('whereAt', () => {
	it('goes from the middle of one cell to the next over a leg, and waits there', () => {
		const roamer = { ...walking(at(3, 1), at(3, 2), 1000), dx: 2, dy: -3 };
		expect(whereAt(small, roamer, 0)).toEqual({ x: 3.5 * CELL + 2, y: 1.5 * CELL - 3 });
		expect(whereAt(small, roamer, 1500)).toEqual({ x: 3.5 * CELL + 2, y: 2 * CELL - 3 });
		expect(whereAt(small, roamer, 5000)).toEqual({ x: 3.5 * CELL + 2, y: 2.5 * CELL - 3 });
	});
});

describe('catchUp', () => {
	it('takes every leg finished by then, and keeps to the open cells', () => {
		const rand = seeded(3);
		let roamer = setOff(small, at(0, 0), 0, rand);
		for (let now = 0; now < 60_000; now += 700) {
			roamer = catchUp(small, roamer, now, rand);
			expect(now).toBeLessThan(roamer.start + roamer.leg + roamer.rest);
			expect(small.open[roamer.from] && small.open[roamer.to]).toBe(true);
			expect(exits(small, roamer.from)).toContain(roamer.to);
		}
	});

	it('sets off afresh from where it got to after a long time away', () => {
		const roamer = walking(at(0, 0), at(1, 0));
		const later = catchUp(small, roamer, 3_600_000, always(0.5));
		expect(later.from).toBe(at(1, 0));
		expect(later.start).toBeLessThanOrEqual(3_600_000);
		expect(later.start + later.leg + later.rest).toBeGreaterThan(3_600_000);
	});
});

describe('nearestOf', () => {
	it('finds the one nearest a point, or none', () => {
		const roamers = [walking(at(0, 0), at(0, 0)), walking(at(4, 3), at(4, 3))];
		expect(nearestOf(small, roamers, { x: 180, y: 130 }, 0)).toBe(1);
		expect(nearestOf(small, roamers, { x: 0, y: 0 }, 0)).toBe(0);
		expect(nearestOf(small, [], { x: 0, y: 0 }, 0)).toBe(-1);
	});
});

describe('seeded', () => {
	it('gives the same numbers for the same seed, between nought and one', () => {
		const a = seeded(9);
		const b = seeded(9);
		for (let n = 0; n < 20; n++) {
			const x = a();
			expect(x).toBe(b());
			expect(x).toBeGreaterThanOrEqual(0);
			expect(x).toBeLessThan(1);
		}
	});
});
