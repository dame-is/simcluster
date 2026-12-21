import { describe, expect, it } from 'vitest';
import {
	FLOOR,
	movedPath,
	roomByStoredId,
	ROOMS,
	roomForPath,
	SUBROOMS,
	subroomForPath,
	subroomsOf,
	type Cells
} from './rooms.ts';

const overlap = (a: Cells, b: Cells) =>
	a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe('the floor', () => {
	const floor = FLOOR;
	const rooms = ROOMS.map((room) => ({ id: room.id, name: room.name, cells: room.cells }));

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
		const { centre } = floor;
		expect(centre.w).toBe(centre.h);
		expect(centre.x + centre.w / 2).toBe(floor.cols / 2);
		expect(centre.y + centre.h / 2).toBe(floor.rows / 2);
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
		// what is going on, then the discs and the arrow. The floor keeps a fourth.
		for (const { cells } of rooms) {
			expect(cells.w).toBeGreaterThanOrEqual(4);
			expect(cells.h).toBeGreaterThanOrEqual(4);
		}
	});

	it('leaves a clear cell between any two rooms', () => {
		const grown = (c: Cells): Cells => ({ x: c.x - 0.5, y: c.y - 0.5, w: c.w + 1, h: c.h + 1 });
		rooms.forEach((a, i) => {
			for (const b of rooms.slice(i + 1))
				expect(overlap(grown(a.cells), grown(b.cells)), `${a.name} and ${b.name}`).toBe(false);
		});
	});

	describe('its heart, which a phone opens on', () => {
		const { heart, centre } = floor;
		const within = (c: Cells) =>
			c.x >= heart.x &&
			c.y >= heart.y &&
			c.x + c.w <= heart.x + heart.w &&
			c.y + c.h <= heart.y + heart.h;
		/** How much of a room the heart takes in, across. */
		const across = (c: Cells) =>
			Math.max(0, Math.min(c.x + c.w, heart.x + heart.w) - Math.max(c.x, heart.x));

		it('is round the mark, and as tall as the rooms are', () => {
			expect(heart.x + heart.w / 2).toBe(centre.x + centre.w / 2);
			expect(heart.y).toBe(0.5);
			expect(heart.y + heart.h).toBe(floor.rows - 0.5);
		});

		it('takes in the mark, the halls, and the rooms above and below the mark whole', () => {
			expect(within(centre)).toBe(true);
			for (const hall of floor.halls) expect(within(hall)).toBe(true);
			const column = rooms.filter(
				({ cells }) => cells.x < centre.x + centre.w && centre.x < cells.x + cells.w
			);
			expect(column.map((room) => room.id).sort()).toEqual(['create', 'forum']);
			for (const room of column) expect(within(room.cells), room.name).toBe(true);
		});

		it('shows the edge of a room on either side, so there is plainly more that way', () => {
			const partly = rooms.filter(({ cells }) => !within(cells) && overlap(cells, heart));
			const left = partly.filter(({ cells }) => cells.x < heart.x);
			const right = partly.filter(({ cells }) => cells.x + cells.w > heart.x + heart.w);
			expect(left.length).toBeGreaterThan(0);
			expect(right.length).toBeGreaterThan(0);
			// Enough of each to be seen for a room, and never a sliver.
			for (const room of partly) expect(across(room.cells), room.name).toBeGreaterThanOrEqual(2);
		});

		it('shows no sliver of a room it does not mean to', () => {
			for (const { cells, name } of rooms) {
				if (!overlap(cells, heart)) continue;
				expect(across(cells), name).toBeGreaterThanOrEqual(2);
			}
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

describe('Create', () => {
	it('holds the Whiteboard and Post Poetry', () => {
		expect(subroomsOf('create').map((sub) => [sub.id, sub.path])).toEqual([
			['whiteboard', '/create/whiteboard'],
			['poetry', '/create/poetry']
		]);
		expect(subroomForPath('/create/poetry')?.name).toBe('Post Poetry');
	});

	it('sends an address from before the Whiteboard moved to where it is now', () => {
		expect(movedPath('/whiteboard')).toBe('/create/whiteboard');
		expect(movedPath('/whiteboard/')).toBe('/create/whiteboard');
		expect(movedPath('/whiteboard/more')).toBe('/create/whiteboard/more');
		expect(movedPath('/create/whiteboard')).toBeNull();
		expect(movedPath('/chat')).toBeNull();
		expect(movedPath('/nowhere')).toBeNull();
		expect(movedPath('/')).toBeNull();
	});

	it('reads a room stored under its old id as the room it went into', () => {
		expect(roomByStoredId('whiteboard')?.id).toBe('create');
		expect(roomByStoredId('create')?.id).toBe('create');
		expect(roomByStoredId('chat')?.id).toBe('chat');
		expect(roomByStoredId('nowhere')).toBeUndefined();
	});
});
