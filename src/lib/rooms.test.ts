import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
	ALL_ROOMS,
	CLOSED_ROOMS,
	doorsOf,
	FLOOR,
	INNER_ROOMS,
	OPEN_ROOMS,
	placesIn,
	ROOMS,
	isClosed,
	roomById,
	roomForPath,
	SUBROOMS,
	subroomForPath,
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
			expect(column.map((room) => room.id).sort()).toEqual(['create', 'redthat']);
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
		const moved = ALL_ROOMS.filter((room) => room.was);
		expect(moved.map((room) => room.id)).toEqual(['whiteboard', 'forge']);
		for (const room of moved) {
			expect(roomForPath(room.was!)).toBe(room);
			expect(existsSync(`src/routes${room.was}/+page.ts`), room.was).toBe(true);
			// Nothing else is at that address.
			expect(ALL_ROOMS.some((other) => (other.path as string) === room.was)).toBe(false);
		}
	});
});

describe('a room inside another', () => {
	it('is a room still, found by its id and by its address under the room that holds it', () => {
		expect(INNER_ROOMS.map((room) => room.id)).toEqual(['whiteboard']);
		for (const room of INNER_ROOMS) {
			const holder = ROOMS.find((other) => other.id === room.parent);
			expect(holder, room.id).toBeDefined();
			expect(roomById(room.id)).toBe(room);
			expect(room.path.startsWith(`${holder!.path}/`), room.path).toBe(true);
			expect(roomForPath(room.path)).toBe(room);
			expect(roomForPath(`${room.path}/`)).toBe(room);
			expect(existsSync(`src/routes${room.path}/+page.svelte`), room.path).toBe(true);
			// It has no tile of its own: it stands where the room that holds it does.
			expect(ROOMS).not.toContain(room);
			expect(room.cells).toEqual(holder!.cells);
		}
		expect(roomForPath('/create')?.id).toBe('create');
		expect(roomForPath('/create/music')?.id).toBe('create');
		expect(roomForPath('/create/nowhere')?.id).toBe('create');
	});

	it('comes after the room that holds it in the list of every room', () => {
		const ids = ALL_ROOMS.map((room) => room.id);
		expect(ids.length).toBe(ROOMS.length + INNER_ROOMS.length);
		expect(new Set(ids).size).toBe(ids.length);
		expect(ids.indexOf('whiteboard')).toBe(ids.indexOf('create') + 1);
	});

	it('counts as being in the tile of the room that holds it', () => {
		expect(placesIn('create')).toEqual(['create', 'whiteboard']);
		expect(placesIn('chat')).toEqual(['chat']);
	});

	it('keeps what it says of itself: only members go in, and what is written there is kept', () => {
		const whiteboard = roomById('whiteboard')!;
		expect(whiteboard.keeps).toBe(true);
		expect(OPEN_ROOMS.has('whiteboard')).toBe(false);
		// It is open to members while the Music beside it is tried.
		expect(UNDER_CONSTRUCTION.has('whiteboard')).toBe(false);
		expect(UNDER_CONSTRUCTION.has('create')).toBe(false);
	});
});

describe('doorsOf', () => {
	it('lists what is inside a room, its own pages first, each in its own ink', () => {
		expect(doorsOf('create')).toEqual([
			{
				id: 'music',
				name: 'Music',
				path: '/create/music',
				blurb: SUBROOMS.find((sub) => sub.id === 'music')!.blurb,
				color: 'var(--data-2)',
				on: 'var(--on-data-2)'
			},
			{
				id: 'whiteboard',
				name: 'Whiteboard',
				path: '/create/whiteboard',
				blurb: roomById('whiteboard')!.blurb,
				color: 'var(--room-whiteboard)',
				on: 'var(--on-room-whiteboard)'
			}
		]);
		expect(doorsOf('landmarks').map((door) => door.id)).toEqual(['top-chicken', 'museum', 'bisk']);
		expect(doorsOf('chat')).toEqual([]);
	});

	it('gives every door an id of its own and a page', () => {
		const doors = ROOMS.flatMap((room) => doorsOf(room.id));
		expect(new Set(doors.map((door) => door.id)).size).toBe(doors.length);
		for (const door of doors) {
			expect(existsSync(`src/routes${door.path}/+page.svelte`), door.path).toBe(true);
			// No door has a room's id but the room that is the door.
			const room = ROOMS.find((other) => other.id === (door.id as RoomId));
			expect(room, door.id).toBeUndefined();
		}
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
		// The Whiteboard is inside Create too, but as a room of its own.
		expect(subroomForPath('/create/whiteboard')).toBeNull();
	});

	it('puts every inner room under its room', () => {
		for (const sub of SUBROOMS) {
			expect(sub.path.startsWith(`/${sub.parent}/`)).toBe(true);
			expect(roomForPath(sub.path)?.id).toBe(sub.parent);
		}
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
