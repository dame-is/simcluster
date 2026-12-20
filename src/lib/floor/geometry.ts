/**
 * The floor's arithmetic: where the window sits over it, where things stand
 * on it, and where a card stands beside one of them. Pure, so it can be
 * tested without a browser.
 */

import { CELL, type Cells } from '#lib/rooms.ts';

/** Where the floor sits in its box: a floor point (x, y) is drawn at (x·k + tx, y·k + ty). */
export type Transform = { k: number; x: number; y: number };

export type Box = { x: number; y: number; w: number; h: number };

/** A rectangle of cells, in the floor's own units. */
export const boxOf = (cells: Cells): Box => ({
	x: cells.x * CELL,
	y: cells.y * CELL,
	w: cells.w * CELL,
	h: cells.h * CELL
});

/**
 * What lies over the window's edges: the site's tools along the top, the
 * zoom buttons along the bottom, on a phone the dock and whatever sheet is
 * up, and beside a picked room the card that describes it. The floor is
 * fitted and centred in what they leave clear.
 */
export type Insets = { top: number; bottom: number; left?: number; right?: number };

const NONE: Insets = { top: 0, bottom: 0 };

/** The part of a window that insets leave clear: where it starts, and how big it is. */
function clearOf(width: number, height: number, insets: Insets) {
	const left = insets.left ?? 0;
	return {
		left,
		top: insets.top,
		w: Math.max(1, width - left - (insets.right ?? 0)),
		h: Math.max(1, height - insets.top - insets.bottom)
	};
}

/** The transform that shows a rectangle of the floor whole and centred in a window, `pad` clear on every side. */
export function frame(
	box: Box,
	width: number,
	height: number,
	pad = 0,
	insets: Insets = NONE
): Transform {
	const clear = clearOf(width, height, insets);
	const k = Math.max(0.05, Math.min((clear.w - 2 * pad) / box.w, (clear.h - 2 * pad) / box.h));
	return {
		k,
		x: clear.left + (clear.w - box.w * k) / 2 - box.x * k,
		y: clear.top + (clear.h - box.h * k) / 2 - box.y * k
	};
}

/** A rectangle with `by` taken off every side. */
export const inset = (box: Box, by: number): Box => ({
	x: box.x + by,
	y: box.y + by,
	w: box.w - 2 * by,
	h: box.h - 2 * by
});

/**
 * The transform that brings a rectangle to the middle of the window for a
 * closer look: zoomed so it takes up `share` of the window's tighter side,
 * but never further out than the window already is, and never past `max`.
 * The middle is the middle of what `insets` leave clear.
 */
export function focus(
	box: Box,
	width: number,
	height: number,
	now: Transform,
	share = 0.5,
	max = 2.5,
	insets: Insets = NONE
): Transform {
	const clear = clearOf(width, height, insets);
	const fill = Math.min((clear.w * share) / box.w, (clear.h * share) / box.h);
	const k = Math.min(max, Math.max(now.k, fill));
	return {
		k,
		x: clear.left + clear.w / 2 - (box.x + box.w / 2) * k,
		y: clear.top + clear.h / 2 - (box.y + box.h / 2) * k
	};
}

/**
 * How small the whole floor can be drawn and still be read. A window that
 * would have to draw it smaller shows part of it instead (`near`).
 */
export const READABLE = 0.5;

/**
 * The transform for a window too small to show the whole floor at a size
 * that can be read: part of the floor, drawn so that its `heart` would fit
 * the window, no smaller than can be read and no larger than life. `about`
 * is what the window is centred on: the heart itself, or the room someone
 * has just come out of. Each way, the window stops at the floor's edge,
 * since there is nothing past it to show; a way the floor is shorter than
 * the window, it is centred.
 */
export function near(
	floor: Box,
	heart: Box,
	about: Box,
	width: number,
	height: number,
	insets: Insets = NONE
): Transform {
	const clear = clearOf(width, height, insets);
	const k = Math.max(READABLE, Math.min(1, clear.w / heart.w, clear.h / heart.h));
	/** One way: where the clear part of the window starts and how long it is, the same for the floor, and the middle of what it is about. */
	const along = (start: number, room: number, from: number, length: number, middle: number) => {
		if (length * k <= room) return start + (room - length * k) / 2 - from * k;
		const wanted = start + room / 2 - middle * k;
		return Math.max(start + room - (from + length) * k, Math.min(start - from * k, wanted));
	};
	return {
		k,
		x: along(clear.left, clear.w, floor.x, floor.w, about.x + about.w / 2),
		y: along(clear.top, clear.h, floor.y, floor.h, about.y + about.h / 2)
	};
}

/** How far apart people stand in a hall, in cells. */
const STEP = 1.5;

/**
 * Where `count` people stand in the halls: along the first from its left
 * end, on into the next, a step apart, never nearer a hall's end than half a
 * cell. Anyone the halls have no room for shares the last spot.
 */
export function hallSpots(halls: readonly Cells[], count: number): { x: number; y: number }[] {
	const spots: { x: number; y: number }[] = [];
	for (const hall of halls) {
		const room = Math.max(1, Math.floor((hall.w - 1) / STEP) + 1);
		for (let i = 0; i < room; i++) {
			spots.push({ x: (hall.x + 0.5 + i * STEP) * CELL, y: (hall.y + 0.7) * CELL });
		}
	}
	if (!spots.length) return [];
	return Array.from({ length: count }, (_, i) => spots[Math.min(i, spots.length - 1)]);
}

/** Where a rectangle of the floor is drawn in the window, under a transform. */
export const onScreen = (box: Box, t: Transform): Box => ({
	x: box.x * t.k + t.x,
	y: box.y * t.k + t.y,
	w: box.w * t.k,
	h: box.h * t.k
});

export type Beside = {
	/** The card's top left corner, in the window. */
	x: number;
	y: number;
	/** Which side of the thing the card stands on. */
	side: 'left' | 'right';
	/** How far down the card's edge the thing's middle is, for the notch that points at it, or null when they do not stand side by side. */
	notch: number | null;
};

/**
 * Where a card stands beside something drawn in the window (a room's tile, a
 * person): on its right where there is room for it, else on its left, else
 * on whichever side has more room, over the thing if it must. Its top is
 * level with the thing's, and it is kept inside the window, `margin` from
 * the sides and clear of `insets`.
 */
export function beside(
	thing: Box,
	card: { w: number; h: number },
	width: number,
	height: number,
	gap = 14,
	margin = 12,
	insets: Insets = NONE
): Beside {
	const right = width - (thing.x + thing.w);
	const left = thing.x;
	const need = card.w + gap + margin;
	const side = right >= need ? 'right' : left >= need ? 'left' : right >= left ? 'right' : 'left';
	const wanted = side === 'right' ? thing.x + thing.w + gap : thing.x - gap - card.w;
	const x = Math.max(margin, Math.min(wanted, width - card.w - margin));
	const low = insets.top + 4;
	const high = Math.max(low, height - insets.bottom - card.h - 4);
	const y = Math.max(low, Math.min(thing.y, high));
	// The notch points at the thing only while the card has not been pushed over it.
	const apart = side === 'right' ? x >= thing.x + thing.w : x + card.w <= thing.x;
	const aim = thing.y + Math.min(thing.h / 2, 30) - y;
	const notch = apart && aim >= 14 && aim <= card.h - 14 ? aim : null;
	return { x, y, side, notch };
}
