import { describe, expect, it } from 'vitest';
import { width } from '#lib/og/type.ts';
import { FLOOR, ROOMS, type Cells, type RoomId } from '#lib/rooms.ts';
import {
	crowd,
	DOT,
	FLUSH,
	freshTag,
	holds,
	LABEL,
	mapName,
	names,
	PAD,
	placeAll,
	STEP,
	under,
	VIEW,
	type Spot
} from './minimap.ts';

/** Whether a dot standing there is drawn wholly inside the rectangle. */
const inside = (at: Spot, box: Cells) =>
	at.x - DOT >= box.x &&
	at.x + DOT <= box.x + box.w &&
	at.y - DOT >= box.y &&
	at.y + DOT <= box.y + box.h;

/** Whether any two dots are drawn over each other. */
const overlap = (spots: Spot[]) =>
	spots.some((a, i) => spots.slice(i + 1).some((b) => Math.hypot(a.x - b.x, a.y - b.y) < 2 * DOT));

describe('VIEW', () => {
	it('holds every room, the mark and the halls', () => {
		const within = (box: Cells) =>
			box.x >= VIEW.x &&
			box.y >= VIEW.y &&
			box.x + box.w <= VIEW.x + VIEW.w &&
			box.y + box.h <= VIEW.y + VIEW.h;
		for (const room of ROOMS) expect(within(room.cells), room.id).toBe(true);
		expect(within(FLOOR.centre)).toBe(true);
		for (const hall of FLOOR.halls) expect(within(hall)).toBe(true);
	});
});

describe('FLUSH', () => {
	it('ends on the outermost rooms at each side, so the map lines up with what is above and below it', () => {
		const left = Math.min(...ROOMS.map((room) => room.cells.x));
		const right = Math.max(...ROOMS.map((room) => room.cells.x + room.cells.w));
		expect(FLUSH.x).toBe(left);
		expect(FLUSH.x + FLUSH.w).toBe(right);
	});

	it('is as tall as the whole view, with room over the top row of rooms for what hangs there', () => {
		expect(FLUSH.y).toBe(VIEW.y);
		expect(FLUSH.h).toBe(VIEW.h);
		expect(Math.min(...ROOMS.map((room) => room.cells.y))).toBeGreaterThan(FLUSH.y);
	});

	it('holds the mark and the halls too', () => {
		for (const box of [FLOOR.centre, ...FLOOR.halls]) {
			expect(box.x).toBeGreaterThanOrEqual(FLUSH.x);
			expect(box.x + box.w).toBeLessThanOrEqual(FLUSH.x + FLUSH.w);
		}
	});
});

describe('holds', () => {
	it('fits at least one dot even in a rectangle smaller than its padding', () => {
		expect(holds({ x: 0, y: 0, w: 1, h: 1 })).toEqual({ cols: 1, rows: 1 });
	});

	it('fits eight under its name in the smallest room', () => {
		const room = (r: (typeof ROOMS)[number]) => holds(under(r.cells));
		const smallest = Math.min(...ROOMS.map((r) => room(r).cols * room(r).rows));
		expect(smallest).toBeGreaterThanOrEqual(8);
	});
});

describe('LABEL', () => {
	// Set as Minimap.svelte sets it: the sans at 700, with no letter-spacing.
	it('writes every room’s name inside its room, in the site’s own type', () => {
		for (const room of ROOMS) {
			const ends = LABEL.inset + width(mapName(room), 'bold', LABEL.size, 0);
			expect(ends, `${mapName(room)} in ${room.cells.w} cells`).toBeLessThanOrEqual(
				room.cells.w - LABEL.end
			);
		}
	});

	it('leaves rooms five cells tall three rows of dots', () => {
		for (const room of ROOMS.filter((r) => r.cells.h === 5))
			expect(holds(under(room.cells)).rows, room.id).toBe(3);
	});
});

describe('freshTag', () => {
	const meets = (a: Cells, b: Cells) =>
		a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

	it('sits on a room’s top right corner, over no other room and not over Home', () => {
		for (const room of ROOMS) {
			for (const count of [3, 12, '99+']) {
				const tag = freshTag(room.cells, count);
				expect(tag.y + tag.h / 2).toBe(room.cells.y);
				expect(tag.x + tag.w).toBeGreaterThan(room.cells.x + room.cells.w);
				for (const other of [...ROOMS.filter((r) => r !== room).map((r) => r.cells), FLOOR.centre])
					expect(meets(tag, other), `${room.id} ${count}`).toBe(false);
			}
		}
	});

	it('grows with the count, and is never narrower than it is tall', () => {
		const box = { x: 0, y: 0, w: 6, h: 4 };
		const one = freshTag(box, 3);
		expect(one.w).toBe(one.h);
		expect(freshTag(box, '99+').w).toBeGreaterThan(freshTag(box, 12).w);
	});
});

describe('crowd', () => {
	it('puts one dot in the middle of a room', () => {
		const box = { x: 2, y: 3, w: 6, h: 4 };
		expect(crowd([box], 1)).toEqual({ spots: [{ x: 5, y: 5 }], more: null });
	});

	it('gathers a short last row in the middle', () => {
		const box = { x: 0, y: 0, w: 6, h: 4 };
		const { cols } = holds(box);
		const { spots } = crowd([box], cols + 1);
		expect(spots.at(-1)!.x).toBeCloseTo(3);
	});

	it('keeps every dot inside its room and apart, however full the room is', () => {
		for (const room of ROOMS) {
			const { cols, rows } = holds(room.cells);
			for (const count of [1, 2, cols, cols + 1, cols * rows]) {
				const { spots, more } = crowd([room.cells], count);
				expect(spots, `${room.id} with ${count}`).toHaveLength(count);
				expect(more).toBeNull();
				for (const at of spots)
					expect(inside(at, room.cells), `${room.id} with ${count}`).toBe(true);
				expect(overlap(spots), `${room.id} with ${count}`).toBe(false);
			}
		}
	});

	it('gives the last place to a number when the room is full', () => {
		const box = ROOMS[0].cells;
		const { cols, rows } = holds(box);
		const full = cols * rows;
		const { spots, more } = crowd([box], full + 5);
		expect(spots).toHaveLength(full - 1);
		expect(more?.count).toBe(6);
		expect(inside(more!.at, box)).toBe(true);
	});

	it('fills one hall before the next', () => {
		const [upper, lower] = FLOOR.halls;
		const { cols } = holds(upper);
		const { spots } = crowd(FLOOR.halls, cols + 1);
		expect(spots.slice(0, cols).every((at) => inside(at, upper))).toBe(true);
		expect(inside(spots[cols], lower)).toBe(true);
	});

	it('draws nothing for nobody', () => {
		expect(crowd([ROOMS[0].cells], 0)).toEqual({ spots: [], more: null });
	});

	it('steps the dots apart by STEP', () => {
		const { spots } = crowd([{ x: 0, y: 0, w: 10, h: 2 * PAD }], 2);
		expect(spots[1].x - spots[0].x).toBeCloseTo(STEP);
	});
});

describe('placeAll', () => {
	const person = (key: string, place: RoomId | 'floor') => ({ key, place });

	it('puts each person in the room they are in, and anyone between rooms in the halls', () => {
		const people = [person('a', 'chat'), person('b', 'floor'), person('c', 'chat')];
		const { dots, more } = placeAll(people);
		expect(more).toEqual([]);
		const chat = ROOMS.find((r) => r.id === 'chat')!.cells;
		for (const { person, at } of dots) {
			if (person.place === 'chat') expect(inside(at, chat)).toBe(true);
			else expect(FLOOR.halls.some((hall) => inside(at, hall))).toBe(true);
		}
		expect(dots.map((d) => d.person.key).sort()).toEqual(['a', 'b', 'c']);
	});

	it('keeps every dot under its room’s name, however full the room is', () => {
		for (const room of ROOMS) {
			const { cols, rows } = holds(under(room.cells));
			const people = Array.from({ length: cols * rows }, (_, i) => person(`p${i}`, room.id));
			for (const { at } of placeAll(people).dots) {
				expect(at.y - DOT, room.id).toBeGreaterThanOrEqual(room.cells.y + LABEL.strip);
				expect(inside(at, room.cells), room.id).toBe(true);
			}
		}
	});

	it('keeps the first person in a full room drawn', () => {
		const people = Array.from({ length: 40 }, (_, i) => person(`p${i}`, 'listening'));
		const { dots, more } = placeAll(people);
		expect(dots[0].person.key).toBe('p0');
		expect(more).toHaveLength(1);
		expect(dots.length + more[0].count).toBe(40);
	});

	it('puts someone in a room it does not know between rooms', () => {
		const { dots, more } = placeAll([{ key: 'x', place: 'ballroom' as RoomId }]);
		expect(more).toEqual([]);
		expect(FLOOR.halls.some((hall) => inside(dots[0].at, hall))).toBe(true);
	});
});

describe('names', () => {
	it('writes a few names the way a sentence would', () => {
		expect(names([])).toBe('');
		expect(names(['Ana'])).toBe('Ana');
		expect(names(['Ana', 'Bo'])).toBe('Ana and Bo');
		expect(names(['Ana', 'Bo', 'Cy'])).toBe('Ana, Bo and Cy');
		expect(names(['Ana', 'Bo', 'Cy', 'Di'])).toBe('Ana, Bo and 2 more');
		expect(names(['Ana', 'Bo', 'Cy', 'Di'], 4)).toBe('Ana, Bo, Cy and Di');
	});
});
