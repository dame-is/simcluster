import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
	CLOSED_ROOMS,
	FLOOR,
	OPEN_ROOMS,
	ROOMS,
	isClosed,
	roomById,
	roomForPath,
	SUBROOMS,
	subroomById,
	subroomForPath,
	subroomsOf,
	UNDER_CONSTRUCTION,
	type Cells,
	type RoomId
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
			expect(column.map((room) => room.id).sort()).toEqual(['redthat', 'whiteboard']);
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
		expect(roomForPath('/tangled')?.id).toBe('forge');
		expect(roomForPath('/')).toBeNull();
		expect(roomForPath('/nowhere')).toBeNull();
	});
});

describe('a room that has moved', () => {
	it('is found at the address it had, which still has a page to send people on', () => {
		const moved = ROOMS.filter((room) => room.was);
		expect(moved.map((room) => room.id)).toEqual(['whiteboard', 'forge', 'photos']);
		for (const room of moved) {
			expect(roomForPath(room.was!)).toBe(room);
			expect(existsSync(`src/routes${room.was}/+page.ts`), room.was).toBe(true);
			// Nothing else is at that address.
			expect(ROOMS.some((other) => (other.path as string) === room.was)).toBe(false);
		}
	});
});

describe('Create, which was the Whiteboard', () => {
	const create = roomById('whiteboard')!;

	it('keeps the id it had, under its new name and at its new address', () => {
		expect(create.name).toBe('Create');
		expect(create.path).toBe('/create');
		expect(roomForPath('/create')).toBe(create);
		expect(roomForPath('/create/whiteboard')).toBe(create);
		expect(roomForPath('/create/music')).toBe(create);
		expect(roomForPath('/create/nowhere')).toBe(create);
		// No room is called by the new name in what is stored.
		expect(roomById('create')).toBeUndefined();
	});

	it('stands where the Whiteboard stood', () => {
		expect(create.cells).toEqual({ x: 15, y: 16, w: 9, h: 5 });
	});

	it('holds the Whiteboard and Music, the board first', () => {
		expect(subroomsOf('whiteboard').map((sub) => [sub.id, sub.name, sub.path])).toEqual([
			['board', 'Whiteboard', '/create/whiteboard'],
			['music', 'Music', '/create/music']
		]);
	});

	it('still finds the board at the address the room had', () => {
		const board = subroomById('board');
		expect(board.was).toBe(create.was);
		expect(subroomForPath('/whiteboard')).toBe(board);
		expect(subroomForPath('/whiteboard/')).toBe(board);
	});

	it('keeps what is written there, for members only, with both things in it open to them', () => {
		expect(create.keeps).toBe(true);
		expect(OPEN_ROOMS.has('whiteboard')).toBe(false);
		expect(UNDER_CONSTRUCTION.has('whiteboard')).toBe(false);
		expect(UNDER_CONSTRUCTION.has('board')).toBe(false);
		// Music was tried by the group's admins until it opened, on 24 December 2026.
		expect(UNDER_CONSTRUCTION.has('music')).toBe(false);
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
		expect(subroomForPath('/create/music')?.id).toBe('music');
		expect(subroomForPath('/create/whiteboard')?.id).toBe('board');
		expect(subroomForPath('/create')).toBeNull();
	});

	it('puts every inner room under its room, with a page and an id no room has', () => {
		for (const sub of SUBROOMS) {
			const holder = roomById(sub.parent)!;
			expect(sub.path.startsWith(`${holder.path}/`), sub.path).toBe(true);
			expect(roomForPath(sub.path)).toBe(holder);
			expect(existsSync(`src/routes${sub.path}/+page.svelte`), sub.path).toBe(true);
			// An id of its own: the gate and the lists tell a room from what is inside one by it.
			expect(roomById(sub.id), sub.id).toBeUndefined();
		}
		expect(new Set(SUBROOMS.map((sub) => sub.id)).size).toBe(SUBROOMS.length);
	});
});

describe('rooms that have closed', () => {
	it('are not among the rooms, and still have their page', () => {
		for (const room of CLOSED_ROOMS) {
			expect(ROOMS.map(({ id }) => id)).not.toContain(room.id);
			expect(roomById(room.id)).toBe(room);
			expect(roomForPath(room.path)).toBe(room);
			expect(isClosed(room)).toBe(true);
			expect(existsSync(`src/routes${room.path}/+page.svelte`), room.path).toBe(true);
		}
		expect(ROOMS.some(isClosed)).toBe(false);
	});

	it('stay as private as they were', () => {
		for (const { id } of CLOSED_ROOMS) expect(OPEN_ROOMS.has(id), id).toBe(false);
	});

	it('stood where another room is now', () => {
		for (const { id, cells } of CLOSED_ROOMS) {
			expect(ROOMS.filter((room) => overlap(room.cells, cells)).length, id).toBeGreaterThan(0);
		}
	});
});

describe('rooms under construction', () => {
	// The gate lets anyone into an open room before it asks who they are
	// (src/lib/atproto/access.svelte.ts), so an open room can't be shut this way.
	it('are members’ rooms, or pages of one, none of them open to all', () => {
		// A page of a room is shut with the gate of the room that holds it.
		const holder = (id: string) => SUBROOMS.find((sub) => sub.id === id)?.parent ?? id;
		const open = [...UNDER_CONSTRUCTION].filter((id) => OPEN_ROOMS.has(holder(id) as RoomId));
		expect(open).toEqual([]);
		for (const id of UNDER_CONSTRUCTION) {
			expect(roomById(id) ?? SUBROOMS.find((sub) => sub.id === id), id).toBeDefined();
		}
	});
});
