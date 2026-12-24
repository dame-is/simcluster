import { describe, expect, it } from 'vitest';
import { CELL, FLOOR, ROOMS } from '#lib/rooms.ts';
import {
	cellAt,
	cellNear,
	exits,
	lanesOf,
	middleOf,
	nextCell,
	onEdge,
	openCells,
	RIM,
	seeded,
	spaceIn,
	stepTo,
	WALL,
	wayOut,
	wayTo,
	within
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

describe('spaceIn', () => {
	it('stops short of the walls, and goes right up to a side that is open', () => {
		// Beside the room: a wall on the left only.
		expect(spaceIn(small, at(3, 1))).toEqual({
			left: 3 * CELL + WALL,
			top: CELL,
			right: 4 * CELL,
			bottom: 2 * CELL
		});
	});

	it('stops further short of the floor’s own edge, which the window cuts', () => {
		const corner = spaceIn(small, at(0, 0));
		expect(corner).toEqual({ left: RIM, top: RIM, right: CELL, bottom: CELL });
		expect(spaceIn(small, at(4, 3))).toMatchObject({
			right: 5 * CELL - RIM,
			bottom: 4 * CELL - RIM
		});
	});
});

describe('middleOf', () => {
	it('is the middle of what there is to walk in', () => {
		expect(middleOf(small, at(3, 1))).toEqual({ x: 3.5 * CELL + WALL / 2, y: 1.5 * CELL });
	});
});

describe('cellAt', () => {
	it('is the cell a point is in, or the nearest to a point off the floor', () => {
		expect(cellAt(small, { x: 3.2 * CELL, y: 1.9 * CELL })).toBe(at(3, 1));
		expect(cellAt(small, { x: -5, y: 9 * CELL })).toBe(at(0, 3));
	});
});

describe('stepTo', () => {
	it('goes where it is told when nothing is in the way', () => {
		const to = { x: 3.6 * CELL, y: 1.4 * CELL };
		expect(stepTo(small, { x: 3.5 * CELL, y: 1.5 * CELL }, to)).toEqual(to);
	});

	it('stops short of a wall and slides along it', () => {
		// From beside the room, down and into it.
		const from = { x: 3.2 * CELL, y: 1.5 * CELL };
		expect(stepTo(small, from, { x: 2.9 * CELL, y: 1.6 * CELL })).toEqual({
			x: 3 * CELL + WALL,
			y: 1.6 * CELL
		});
	});

	it('goes through to the next cell where that is open', () => {
		const to = { x: 4.05 * CELL, y: 1.5 * CELL };
		expect(stepTo(small, { x: 3.95 * CELL, y: 1.5 * CELL }, to)).toEqual(to);
	});

	it('keeps as far from a room’s corner as from its walls', () => {
		// The room's top right corner is at (3, 1); this is just up and right of it.
		const round = stepTo(small, { x: 3 * CELL + 8, y: CELL - 8 }, { x: 3 * CELL + 1, y: CELL - 1 });
		expect(Math.hypot(round.x - 3 * CELL, round.y - CELL)).toBeCloseTo(WALL);
	});

	it('never cuts across a corner into a room', () => {
		const round = stepTo(small, { x: 3 * CELL + 2, y: CELL - 2 }, { x: 3 * CELL - 3, y: CELL + 3 });
		expect(small.open[cellAt(small, round)]).toBe(true);
	});

	it('stays inside the floor’s edge', () => {
		const to = stepTo(small, { x: 30, y: 30 }, { x: 5, y: 5 });
		expect(to).toEqual({ x: RIM, y: RIM });
	});
});

describe('nextCell', () => {
	it('keeps on the way it was going, when it can and chooses to', () => {
		expect(nextCell(small, at(0, 0), at(1, 0), always(0))).toBe(at(2, 0));
	});

	it('turns, rather than going back, where it cannot go on', () => {
		// Along the top to the corner: the only way not back is down.
		expect(nextCell(small, at(3, 0), at(4, 0), always(0))).toBe(at(4, 1));
	});

	it('goes back the way it came only at a dead end', () => {
		expect(nextCell(lanesOf(3, 1, []), 1, 2, always(0.99))).toBe(1);
	});

	it('goes any way there is from a standstill, and nowhere from a cell shut in', () => {
		expect(exits(small, at(3, 1))).toContain(nextCell(small, at(3, 1), at(3, 1), always(0.4)));
		expect(nextCell(lanesOf(1, 1, []), 0, 0, always(0.4))).toBe(0);
	});
});

describe('cellNear', () => {
	it('finds the open cell whose lane runs nearest a point', () => {
		// In the middle of the room: its corners are as near as each other, and the first wins.
		expect(cellNear(small, { x: 2 * CELL, y: 2 * CELL })).toBe(at(1, 0));
		expect(cellNear(small, { x: 2.9 * CELL, y: 1.6 * CELL })).toBe(at(3, 1));
		expect(cellNear(lanesOf(2, 2, [{ x: 0, y: 0, w: 2, h: 2 }]), { x: 0, y: 0 })).toBe(-1);
	});
});

describe('wayOut', () => {
	/*
	 * Seven by five, with a room round three sides of the middle:
	 *
	 *   . . . . . . .
	 *   . # # # # # .
	 *   . # . . . # .
	 *   . # # . # # .
	 *   . . . . . . .
	 */
	const nook = lanesOf(7, 5, [
		{ x: 1, y: 1, w: 5, h: 1 },
		{ x: 1, y: 2, w: 1, h: 2 },
		{ x: 5, y: 2, w: 1, h: 2 },
		{ x: 2, y: 3, w: 1, h: 1 },
		{ x: 4, y: 3, w: 1, h: 1 }
	]);
	const cell = (c: number, r: number) => r * 7 + c;

	it('goes the shortest way to the edge, ending on it', () => {
		expect(wayOut(nook, cell(2, 2))).toEqual([cell(3, 2), cell(3, 3), cell(3, 4)]);
		expect(wayOut(nook, cell(3, 3))).toEqual([cell(3, 4)]);
	});

	it('has nowhere to go from the edge, or from a cell shut in', () => {
		expect(wayOut(nook, cell(0, 2))).toEqual([]);
		const shut = lanesOf(3, 3, [
			{ x: 1, y: 0, w: 1, h: 1 },
			{ x: 0, y: 1, w: 1, h: 1 },
			{ x: 2, y: 1, w: 1, h: 1 },
			{ x: 1, y: 2, w: 1, h: 1 }
		]);
		expect(wayOut(shut, 4)).toEqual([]);
	});

	it('finds the edge from every open cell on Home', () => {
		const home = lanesOf(FLOOR.cols, FLOOR.rows, [
			...ROOMS.map((room) => room.cells),
			FLOOR.centre,
			...FLOOR.halls
		]);
		for (const from of openCells(home)) {
			const way = wayOut(home, from);
			if (onEdge(home, from)) expect(way).toEqual([]);
			else {
				expect(onEdge(home, way.at(-1)!)).toBe(true);
				[from, ...way].slice(1).forEach((step, i) => {
					expect(exits(home, [from, ...way][i])).toContain(step);
				});
			}
		}
	});
});

describe('wayTo', () => {
	it('goes the shortest way to a cell that will do, round what is in between', () => {
		// From left of the room to right of it: three across and one up and one down, whichever way round.
		const way = wayTo(small, at(0, 1), (cell) => cell === at(3, 1));
		expect(way).toHaveLength(5);
		expect(way.at(-1)).toBe(at(3, 1));
	});

	it('has nowhere to go from a cell that will do already', () => {
		expect(wayTo(small, at(0, 1), (cell) => cell === at(0, 1))).toEqual([]);
	});
});

describe('within', () => {
	it('gives how many steps off each cell near one is, by the ways there are', () => {
		const near = within(small, at(0, 1), 2);
		expect(near.get(at(0, 1))).toBe(0);
		expect(near.get(at(0, 0))).toBe(1);
		expect(near.get(at(1, 0))).toBe(2);
		// Two across, but the room is in between.
		expect(near.has(at(2, 1))).toBe(false);
		expect(near.has(at(2, 0))).toBe(false);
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
