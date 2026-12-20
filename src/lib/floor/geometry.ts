/**
 * The floor's arithmetic: where the window sits over it, and where things
 * stand on it. Pure, so it can be tested without a browser.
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
 * What lies over the window's top and bottom edges: a status bar, the zoom
 * buttons, on a phone the dock and whatever sheet is up. The floor is
 * fitted and centred in what they leave clear.
 */
export type Insets = { top: number; bottom: number };

const NONE: Insets = { top: 0, bottom: 0 };

/** The transform that shows a rectangle of the floor whole and centred in a window, `pad` clear on every side. */
export function frame(
	box: Box,
	width: number,
	height: number,
	pad = 0,
	insets: Insets = NONE
): Transform {
	const clear = Math.max(1, height - insets.top - insets.bottom);
	const k = Math.max(0.05, Math.min((width - 2 * pad) / box.w, (clear - 2 * pad) / box.h));
	return {
		k,
		x: (width - box.w * k) / 2 - box.x * k,
		y: insets.top + (clear - box.h * k) / 2 - box.y * k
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
	const clear = Math.max(1, height - insets.top - insets.bottom);
	const fill = Math.min((width * share) / box.w, (clear * share) / box.h);
	const k = Math.min(max, Math.max(now.k, fill));
	return {
		k,
		x: width / 2 - (box.x + box.w / 2) * k,
		y: insets.top + clear / 2 - (box.y + box.h / 2) * k
	};
}

/** Which arrangement suits a window: rooms stacked for a tall one, side by side otherwise. */
export const arrangementFor = (width: number, height: number): 'wide' | 'tall' =>
	width > 0 && height > 0 && width / height < 0.85 ? 'tall' : 'wide';

/** How far apart people stand in a hall, in cells. */
const STEP = 1.5;

/**
 * Where `count` people stand in the halls: along the first from its left
 * end, on into the next, a step apart. Anyone the halls have no room for
 * shares the last spot.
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
