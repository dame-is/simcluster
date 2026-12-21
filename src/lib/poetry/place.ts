/**
 * Where a tile goes in the studio's field when it is tapped rather than
 * dragged: after the last tile of the poem, on its row if there is room,
 * else at the start of the next. Everything here is in pixels of the field
 * as it is drawn, and the studio turns the answer into thousandths
 * (./layout.ts).
 */

import { hash } from './words.ts';

/** A tile on the field as drawn: its centre and its size, in pixels. */
export type Drawn = { cx: number; cy: number; w: number; h: number };

/** How much of the field's width is left clear at each side, and of its height at the top. */
export const MARGIN = 0.05;

/**
 * The centre for a tile `w` by `h` placed after the others: right of the
 * last tile in reading order, a quarter of a tile's height away, or at the
 * start of a new row under it. Rows are read as ./layout.ts reads them,
 * by how near the tiles' centres are. Stays inside the field.
 */
export function nextSpot(
	placed: readonly Drawn[],
	w: number,
	h: number,
	width: number,
	height: number
): { cx: number; cy: number } {
	const left = width * MARGIN + w / 2;
	const top = height * MARGIN + h / 2;
	const gap = h / 4;
	const clampX = (x: number) => Math.min(width - w / 2, Math.max(w / 2, x));
	const clampY = (y: number) => Math.min(height - h / 2, Math.max(h / 2, y));
	if (!placed.length) return { cx: clampX(left), cy: clampY(top) };
	const lowest = Math.max(...placed.map((t) => t.cy));
	const row = placed.filter((t) => lowest - t.cy <= h / 2);
	const last = row.reduce((a, b) => (b.cx + b.w / 2 > a.cx + a.w / 2 ? b : a));
	const cx = last.cx + last.w / 2 + gap + w / 2;
	if (cx + w / 2 <= width * (1 - MARGIN)) return { cx: clampX(cx), cy: clampY(last.cy) };
	const tallest = Math.max(...row.map((t) => t.h));
	return { cx: clampX(left), cy: clampY(lowest + tallest / 2 + gap + h / 2) };
}

/**
 * The small tilt a tile is put down with, in whole degrees between -3 and 3,
 * the same each time for the same tile, as a magnet is never quite straight.
 */
export const tiltOf = (id: string) => (hash(`tilt ${id}`) % 7) - 3;
