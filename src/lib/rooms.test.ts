import { describe, expect, it } from 'vitest';
import { FLOOR, ROOMS, roomForPath, SUBROOMS, subroomForPath, type Cells } from './rooms.ts';

const overlap = (a: Cells, b: Cells) =>
	a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe.each(['wide', 'tall'] as const)('the %s floor', (arrangement) => {
	const floor = FLOOR[arrangement];
	const rooms = ROOMS.map((room) => ({ name: room.name, cells: room[arrangement] }));

	it('keeps every room inside the floor, a clear cell from its edge', () => {
		for (const { cells } of rooms) {
			expect(cells.x).toBeGreaterThanOrEqual(1);
			expect(cells.y).toBeGreaterThanOrEqual(1);
			expect(cells.x + cells.w).toBeLessThanOrEqual(floor.cols - 1);
			expect(cells.y + cells.h).toBeLessThanOrEqual(floor.rows - 1);
		}
	});

	it('has no two rooms on the same cell', () => {
		rooms.forEach((a, i) => {
			for (const b of rooms.slice(i + 1))
				expect(overlap(a.cells, b.cells), `${a.name} and ${b.name}`).toBe(false);
		});
	});

	it('keeps the halls clear of the rooms', () => {
		for (const hall of floor.halls) {
			for (const room of rooms) expect(overlap(hall, room.cells), room.name).toBe(false);
		}
	});

	it('stands the mark in a square in the middle of the floor', () => {
		// The middle to within half a cell: the tall floor has one more row above the mark than below it.
		const { centre } = floor;
		expect(centre.w).toBe(centre.h);
		expect(Math.abs(centre.x + centre.w / 2 - floor.cols / 2)).toBeLessThanOrEqual(0.5);
		expect(Math.abs(centre.y + centre.h / 2 - floor.rows / 2)).toBeLessThanOrEqual(0.5);
	});

	it('keeps the mark a clear cell from every room', () => {
		const grown = (c: Cells): Cells => ({ x: c.x - 0.5, y: c.y - 0.5, w: c.w + 1, h: c.h + 1 });
		for (const room of rooms)
			expect(overlap(grown(floor.centre), grown(room.cells)), room.name).toBe(false);
	});

	it('keeps the halls beside the mark, not under it', () => {
		expect(floor.halls.length).toBeGreaterThan(0);
		for (const hall of floor.halls) expect(overlap(hall, floor.centre)).toBe(false);
	});

	it('gives every room space for its name, who is in it and the way in', () => {
		// Four cells across holds the longest name. Down, a tile needs three: the name and
		// what is going on, then the discs and the arrow. The wide floor keeps a fourth.
		for (const { cells } of rooms) {
			expect(cells.w).toBeGreaterThanOrEqual(4);
			expect(cells.h).toBeGreaterThanOrEqual(arrangement === 'tall' ? 3 : 4);
		}
	});

	it('leaves a clear cell between any two rooms', () => {
		const grown = (c: Cells): Cells => ({ x: c.x - 0.5, y: c.y - 0.5, w: c.w + 1, h: c.h + 1 });
		rooms.forEach((a, i) => {
			for (const b of rooms.slice(i + 1))
				expect(overlap(grown(a.cells), grown(b.cells)), `${a.name} and ${b.name}`).toBe(false);
		});
	});
});

describe('roomForPath', () => {
	it('finds the room a path is in', () => {
		expect(roomForPath('/chat')?.id).toBe('chat');
		expect(roomForPath('/arcade/circle')?.id).toBe('arcade');
		expect(roomForPath('/')).toBeNull();
		expect(roomForPath('/nowhere')).toBeNull();
	});
});

describe('subroomForPath', () => {
	it('finds the room inside a room that a path is in', () => {
		expect(subroomForPath('/landmarks/museum')?.id).toBe('museum');
		expect(subroomForPath('/landmarks/museum/')?.id).toBe('museum');
		expect(subroomForPath('/landmarks/top-chicken')?.id).toBe('top-chicken');
		expect(subroomForPath('/landmarks')).toBeNull();
		expect(subroomForPath('/landmarks/nowhere')).toBeNull();
		expect(subroomForPath('/museum')).toBeNull();
	});

	it('puts every inner room under its room', () => {
		for (const sub of SUBROOMS) {
			expect(sub.path.startsWith(`/${sub.parent}/`)).toBe(true);
			expect(roomForPath(sub.path)?.id).toBe(sub.parent);
		}
	});
});
