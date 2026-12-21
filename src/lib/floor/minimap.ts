/**
 * The minimap: Home's floor drawn small, with a dot for everyone who is
 * around, for the corner of the other pages (MinimapCorner.svelte) and for
 * the overview (src/lib/ui/Overview.svelte). This is its arithmetic, in the
 * floor's own cells, so it can be tested without a browser: how much of the
 * floor it shows, where each room's name is written, where each person's
 * dot stands, and how a few names are written in a line.
 */

import { FLOOR, roomById, type Cells, type Room, type RoomId } from '#lib/rooms.ts';

/** What the minimap shows: the floor less half of the clear cell round the rooms, as Home fits it. */
export const VIEW: Cells = { x: 0.5, y: 0.5, w: FLOOR.cols - 1, h: FLOOR.rows - 1 };

/** How far apart two dots stand, how far in from a room's edge the nearest may be, and a dot's radius, in cells. */
export const STEP = 1.25;
export const PAD = 0.75;
export const DOT = 0.52;

export type Spot = { x: number; y: number };

/**
 * Each room's name, written small along its top, since four inks are not
 * enough to tell thirteen rooms apart: its size, how far in from the room's
 * top left corner it starts, how far short of the right edge it must stop
 * (where it is cut, should it run on), and the strip along the top it takes,
 * which the dots stand under. In cells. The strip is a cell, so that a room
 * five cells tall still holds three rows of dots.
 */
export const LABEL = { size: 0.95, inset: 0.4, end: 0.25, strip: 1 };

/**
 * Where a room's count of new things sits (src/lib/news): on its top right
 * corner, as a count sits on an app's icon, half of it out in the cell
 * between rooms, so the room's name runs under it no more than a little.
 * Wide enough for the count, which is never more than three characters
 * ("99+"). In cells, with the size of its figures.
 */
export function freshTag(
	box: Cells,
	count: number | string
): { x: number; y: number; w: number; h: number; size: number } {
	const h = 1.2;
	const size = 0.8;
	const w = Math.max(h, String(count).length * size * 0.62 + 0.6);
	const right = box.x + box.w + Math.min(0.5, w / 2 - 0.1);
	return { x: right - w, y: box.y - h / 2, w, h, size };
}

/** What a room is called on the minimap: its short name, if it has one. */
export const mapName = (room: Room) => room.short ?? room.name;

/** Where a room's dots stand: the room less the strip its name is written in. */
export const under = (box: Cells): Cells => ({
	...box,
	y: box.y + LABEL.strip,
	h: box.h - LABEL.strip
});

/** How many dots a rectangle holds, across and down. Always at least one each way. */
export function holds(box: Cells, step = STEP, pad = PAD): { cols: number; rows: number } {
	return {
		cols: Math.floor(Math.max(0, box.w - 2 * pad) / step) + 1,
		rows: Math.floor(Math.max(0, box.h - 2 * pad) / step) + 1
	};
}

/**
 * Where `count` dots stand in a run of rectangles: the first rectangle takes
 * as many as it holds, then the next, and so on. In each the dots are set in
 * rows gathered in its middle, a short last row in the middle too. When there
 * are more dots than all of them hold, the last place goes to how many more
 * there are (`more`), so nobody is drawn outside the rooms.
 */
export function crowd(
	boxes: readonly Cells[],
	count: number,
	step = STEP,
	pad = PAD
): { spots: Spot[]; more: { at: Spot; count: number } | null } {
	const room = boxes.map((box) => holds(box, step, pad));
	const total = room.reduce((sum, { cols, rows }) => sum + cols * rows, 0);
	let left = Math.min(Math.max(0, Math.floor(count)), total);
	const spots: Spot[] = [];
	boxes.forEach((box, b) => {
		const { cols, rows } = room[b];
		const here = Math.min(left, cols * rows);
		left -= here;
		if (!here) return;
		const across = Math.min(here, cols);
		const down = Math.ceil(here / across);
		const top = box.y + box.h / 2 - ((down - 1) * step) / 2;
		for (let i = 0; i < here; i++) {
			const row = Math.floor(i / across);
			const inRow = row < down - 1 ? across : here - row * across;
			const start = box.x + box.w / 2 - ((inRow - 1) * step) / 2;
			spots.push({ x: start + (i % across) * step, y: top + row * step });
		}
	});
	if (count <= total || !spots.length) return { spots, more: null };
	const at = spots.pop()!;
	return { spots, more: { at, count: count - spots.length } };
}

/** Where a person is, as presence says it: a room, or the floor between rooms. */
type Placed = { key: string; place: RoomId | 'floor' };

/**
 * Where everyone's dot stands: in the room they are in, under its name, or
 * in the halls above and below the mark for anyone between rooms, as on
 * Home. People keep their order within a place, so whoever is first (you,
 * in presence's list) is never the one left out for a number.
 */
export function placeAll<P extends Placed>(
	people: readonly P[]
): { dots: { person: P; at: Spot }[]; more: { place: P['place']; at: Spot; count: number }[] } {
	const by = new Map<P['place'], P[]>();
	for (const person of people) {
		// A place this copy of the site does not know, from a newer one, counts as between rooms.
		const place = roomById(person.place) ? person.place : 'floor';
		by.set(place, [...(by.get(place) ?? []), person]);
	}
	const dots: { person: P; at: Spot }[] = [];
	const more: { place: P['place']; at: Spot; count: number }[] = [];
	for (const [place, here] of by) {
		const room = roomById(place);
		const laid = crowd(room ? [under(room.cells)] : FLOOR.halls, here.length);
		laid.spots.forEach((at, i) => dots.push({ person: here[i], at }));
		if (laid.more) more.push({ place, ...laid.more });
	}
	return { dots, more };
}

/** A few names in a line: "Ana", "Ana and Bo", "Ana, Bo and Cy", "Ana, Bo and 3 more". */
export function names(list: readonly string[], most = 3): string {
	if (list.length <= 1) return list[0] ?? '';
	const shown = list.length > most ? list.slice(0, most - 1) : list.slice(0, -1);
	const last = list.length > most ? `${list.length - shown.length} more` : list[list.length - 1];
	return `${shown.join(', ')} and ${last}`;
}
