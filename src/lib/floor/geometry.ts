/**
 * The floor's arithmetic: where the window sits over it, where it may come
 * to rest and on what, where things stand on it, and where a card stands
 * beside one of them. Pure, so it can be tested without a browser.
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

/** A range a number is kept in. */
type Range = [min: number, max: number];

const within = (value: number, [min, max]: Range) => Math.max(min, Math.min(max, value));

/**
 * One way across the window, where the floor's offset may come to rest at
 * a scale: anywhere that does not show past the floor's edge, or, where the
 * floor is shorter than the window that way, the one place that stands it
 * in the middle.
 */
function reach(start: number, room: number, from: number, length: number, k: number): Range {
	if (length * k <= room) {
		const middle = start + (room - length * k) / 2 - from * k;
		return [middle, middle];
	}
	return [start + room - (from + length) * k, start - from * k];
}

/** Where the floor's offset may come to rest at a scale, each way. */
export function bounds(
	floor: Box,
	k: number,
	width: number,
	height: number,
	insets: Insets = NONE
): { x: Range; y: Range } {
	const clear = clearOf(width, height, insets);
	return {
		x: reach(clear.left, clear.w, floor.x, floor.w, k),
		y: reach(clear.top, clear.h, floor.y, floor.h, k)
	};
}

/** A transform moved the least it has to, to be somewhere the floor may rest. */
export function into(
	floor: Box,
	at: Transform,
	width: number,
	height: number,
	insets: Insets = NONE
): Transform {
	const may = bounds(floor, at.k, width, height, insets);
	return { k: at.k, x: within(at.x, may.x), y: within(at.y, may.y) };
}

/**
 * Where the window comes to rest on one thing on the floor, at the scale
 * it is at. Each way: a thing that fits the window with `margin` to spare
 * is put in the middle of it. One that does not is left where it is, so
 * long as the window is looking at nothing but the thing and its margin;
 * otherwise it is moved the least that makes that so. Then the floor's own
 * edges have their say (`bounds`).
 */
export function settle(
	floor: Box,
	thing: Box,
	at: Transform,
	width: number,
	height: number,
	insets: Insets = NONE,
	margin = CELL / 2
): Transform {
	const clear = clearOf(width, height, insets);
	const k = at.k;
	const along = (start: number, room: number, from: number, size: number, now: number) =>
		(size + 2 * margin) * k <= room
			? start + room / 2 - (from + size / 2) * k
			: within(now, [start + room - (from + size + margin) * k, start - (from - margin) * k]);
	return into(
		floor,
		{
			k,
			x: along(clear.left, clear.w, thing.x, thing.w, at.x),
			y: along(clear.top, clear.h, thing.y, thing.h, at.y)
		},
		width,
		height,
		insets
	);
}

/** A transform at another scale, with the same point of the floor under `point` of the window. */
export function scaled(at: Transform, k: number, point: { x: number; y: number }): Transform {
	const by = k / at.k;
	return { k, x: point.x - (point.x - at.x) * by, y: point.y - (point.y - at.y) * by };
}

/** The middle of the part of a window that insets leave clear. */
export function middleOf(width: number, height: number, insets: Insets = NONE) {
	const clear = clearOf(width, height, insets);
	return { x: clear.left + clear.w / 2, y: clear.top + clear.h / 2 };
}

/**
 * How large the floor is drawn in a window too small to show the whole of
 * it at a size that can be read: so that its `heart` would fit the window,
 * no smaller than can be read and no larger than life.
 */
export function closeUp(heart: Box, width: number, height: number, insets: Insets = NONE): number {
	const clear = clearOf(width, height, insets);
	return Math.max(READABLE, Math.min(1, clear.w / heart.w, clear.h / heart.h));
}

/**
 * The transform a window like that opens on: the floor at that size, with
 * `about` in the middle of the window. `about` is the heart itself, or the
 * room someone has just come out of. Each way, the window stops at the
 * floor's edge, since there is nothing past it to show; a way the floor is
 * shorter than the window, it is centred.
 */
export function near(
	floor: Box,
	heart: Box,
	about: Box,
	width: number,
	height: number,
	insets: Insets = NONE
): Transform {
	const k = closeUp(heart, width, height, insets);
	const middle = middleOf(width, height, insets);
	const on = {
		k,
		x: middle.x - (about.x + about.w / 2) * k,
		y: middle.y - (about.y + about.h / 2) * k
	};
	return settle(floor, about, on, width, height, insets);
}

/** Something on the floor the window can come to rest on: a room, or the mark. */
export type Thing = { id: string; box: Box };

/** How far a point is from a rectangle: nothing, if it is on it. */
const apart = (point: { x: number; y: number }, box: Box) =>
	Math.hypot(
		Math.max(box.x - point.x, 0, point.x - (box.x + box.w)),
		Math.max(box.y - point.y, 0, point.y - (box.y + box.h))
	);

/** The thing nearest a point of the floor: the one it is on, or the one whose edge is closest. */
export function nearestTo(things: readonly Thing[], point: { x: number; y: number }): Thing {
	return things.reduce((best, thing) =>
		apart(point, thing.box) < apart(point, best.box) ? thing : best
	);
}

/**
 * The thing a window comes to rest on from where it is, and where that
 * leaves it. It is the one that takes least to bring it to rest on (`settle`),
 * counting how far the floor has to move and how far from the middle of the
 * window the thing is once it has. So the thing in the middle of the window
 * wins, and where the floor's edge or a short floor keeps a thing out of the
 * middle, it can still be come to rest on: by going as far towards it as
 * the floor goes. A window that is past the floor's edge is counted from
 * the edge.
 */
export function resting(
	floor: Box,
	things: readonly Thing[],
	at: Transform,
	width: number,
	height: number,
	insets: Insets = NONE
): { thing: Thing; to: Transform } {
	const from = into(floor, at, width, height, insets);
	const middle = middleOf(width, height, insets);
	let best: { thing: Thing; to: Transform } | null = null;
	let least = Infinity;
	for (const thing of things) {
		const to = settle(floor, thing.box, from, width, height, insets);
		const under = { x: (middle.x - to.x) / to.k, y: (middle.y - to.y) / to.k };
		const cost = Math.hypot(to.x - from.x, to.y - from.y) + apart(under, thing.box) * to.k;
		if (cost < least - 1e-6) [best, least] = [{ thing, to }, cost];
	}
	return best ?? { thing: things[0], to: from };
}

/**
 * The next thing over from one, the way an arrow key points (`dx`, `dy`:
 * one of them 1 or -1). It is the nearest whose middle lies that way, with
 * anything off to the side counted as twice as far. Null when there is
 * nothing that way.
 */
export function beyond(
	things: readonly Thing[],
	from: Thing,
	dx: number,
	dy: number
): Thing | null {
	const middle = (box: Box) => ({ x: box.x + box.w / 2, y: box.y + box.h / 2 });
	const here = middle(from.box);
	let best: Thing | null = null;
	let least = Infinity;
	for (const thing of things) {
		if (thing.id === from.id) continue;
		const there = middle(thing.box);
		const ahead = (there.x - here.x) * dx + (there.y - here.y) * dy;
		const aside = Math.abs((there.x - here.x) * dy) + Math.abs((there.y - here.y) * dx);
		if (ahead <= 0 || aside > ahead * 1.5) continue;
		const far = ahead + aside * 2;
		if (far < least) [best, least] = [thing, far];
	}
	return best;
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
