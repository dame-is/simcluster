/**
 * Where Home draws a pull towards a room that has something new in it, when
 * the tag on its tile that says so is not in view: a chip just inside the
 * edge of what the window leaves clear, and a glow on that edge behind it
 * (Pulls.svelte). It goes by the tag and not the whole tile, so a room with
 * news always shows one or the other, even when most of its tile is in view
 * and its tag is just off the edge.
 *
 * The chip stands on the edge the tag is furthest beyond, as near the tag as
 * that edge goes: level with it, for a tag off to one side, so that it is
 * where the tag would come in if the floor were dragged straight across,
 * and in the corner for one off both ways. Its arrow points from there at
 * the tag. As the floor is dragged the chips slide along the edges, and one
 * goes once its tag has come into view.
 *
 * Chips on the same edge are moved apart along it so none covers another.
 * Pure, so it can be tested without a browser.
 */

import { onScreen, type Box, type Insets, type Transform } from './geometry.ts';

/**
 * Where a tile's tag stands, in the floor's own units: on its top edge, its
 * right end a little in from the tile's (RoomTile.svelte). The size is a
 * little more than the widest a tag is drawn, "99+ new" where the floor
 * opens small, so a tag counts as in view only when all of it is.
 */
export const TAG = { right: 12, w: 72, h: 24 };

export const tagOf = (tile: Box): Box => ({
	x: tile.x + tile.w - TAG.right - TAG.w,
	y: tile.y - TAG.h / 2,
	w: TAG.w,
	h: TAG.h
});

/** Something to point at: where it is on the floor, and how big its chip is drawn, in pixels. */
export type Target = { id: string; box: Box; w: number; h: number };

export type Side = 'top' | 'right' | 'bottom' | 'left';

export type Pull = {
	id: string;
	/** Where the chip's middle is, in the window. */
	x: number;
	y: number;
	/** The point on the edge of what is clear beside the chip: the glow's middle. */
	ex: number;
	ey: number;
	/** Which way the tag lies from the chip, as a line one long. */
	dx: number;
	dy: number;
	/** Which edge the chip is on. */
	side: Side;
};

/** A thing with at least this much of it in view needs no pull: all of it, less a hair for rounding. */
export const SHOWN = 0.999;
/** How far a chip stands in from the edge of what is clear, and how far apart chips on one edge are kept. */
export const MARGIN = 10;
export const GAP = 6;

type Rect = { left: number; top: number; right: number; bottom: number };

/** How much of a rectangle in the window is inside another, as a share of it. */
export function shareIn(box: Box, clear: Rect): number {
	const w = Math.min(box.x + box.w, clear.right) - Math.max(box.x, clear.left);
	const h = Math.min(box.y + box.h, clear.bottom) - Math.max(box.y, clear.top);
	if (w <= 0 || h <= 0 || box.w <= 0 || box.h <= 0) return 0;
	return (w * h) / (box.w * box.h);
}

const within = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

/** Which way is out of the window through each edge. */
const OUT: Record<Side, [number, number]> = {
	top: [0, -1],
	right: [1, 0],
	bottom: [0, 1],
	left: [-1, 0]
};

/**
 * The pulls for the targets that are not in view, under the transform `t`
 * in a window `width` by `height`, clear of `insets`. A target wholly in
 * view gets none, and a window too small to stand a chip in gets none.
 */
export function pullsFor(
	targets: readonly Target[],
	t: Transform,
	width: number,
	height: number,
	insets: Insets
): Pull[] {
	const clear: Rect = {
		left: insets.left ?? 0,
		top: insets.top,
		right: width - (insets.right ?? 0),
		bottom: height - insets.bottom
	};
	if (clear.right <= clear.left || clear.bottom <= clear.top) return [];

	const out: (Pull & { w: number; h: number })[] = [];
	for (const target of targets) {
		const seen = onScreen(target.box, t);
		if (shareIn(seen, clear) >= SHOWN) continue;
		// Where the chip's middle may go: inside what is clear, by the margin and half the chip.
		const left = clear.left + MARGIN + target.w / 2;
		const right = clear.right - MARGIN - target.w / 2;
		const top = clear.top + MARGIN + target.h / 2;
		const bottom = clear.bottom - MARGIN - target.h / 2;
		if (left > right || top > bottom) continue;
		const px = seen.x + seen.w / 2;
		const py = seen.y + seen.h / 2;
		// How far beyond each edge the tag's middle is; one only just over an edge is beyond the nearest.
		const beyond: Record<Side, number> = {
			top: clear.top - py,
			right: px - clear.right,
			bottom: py - clear.bottom,
			left: clear.left - px
		};
		const side = (Object.keys(beyond) as Side[]).reduce((a, b) => (beyond[b] > beyond[a] ? b : a));
		const x = side === 'left' ? left : side === 'right' ? right : within(px, left, right);
		const y = side === 'top' ? top : side === 'bottom' ? bottom : within(py, top, bottom);
		const length = Math.hypot(px - x, py - y);
		const [dx, dy] = length >= 1 ? [(px - x) / length, (py - y) / length] : OUT[side];
		out.push({
			id: target.id,
			x,
			y,
			ex: side === 'left' ? clear.left : side === 'right' ? clear.right : x,
			ey: side === 'top' ? clear.top : side === 'bottom' ? clear.bottom : y,
			dx,
			dy,
			side,
			w: target.w,
			h: target.h
		});
	}

	// Chips on one edge are moved apart along it, first one way and then, where that ran them off its end, back.
	for (const side of ['top', 'right', 'bottom', 'left'] as const) {
		const along = side === 'left' || side === 'right' ? 'y' : 'x';
		const size = along === 'y' ? 'h' : 'w';
		const row = out.filter((p) => p.side === side).sort((a, b) => a[along] - b[along]);
		if (row.length < 2) continue;
		const start = along === 'y' ? clear.top + MARGIN : clear.left + MARGIN;
		const end = along === 'y' ? clear.bottom - MARGIN : clear.right - MARGIN;
		const apart = (a: (typeof row)[number], b: (typeof row)[number]) =>
			(a[size] + b[size]) / 2 + GAP;
		for (let i = 1; i < row.length; i++) {
			row[i][along] = Math.max(row[i][along], row[i - 1][along] + apart(row[i - 1], row[i]));
		}
		const last = row[row.length - 1];
		last[along] = Math.min(last[along], end - last[size] / 2);
		for (let i = row.length - 2; i >= 0; i--) {
			row[i][along] = Math.min(row[i][along], row[i + 1][along] - apart(row[i], row[i + 1]));
		}
		row[0][along] = Math.max(row[0][along], start + row[0][size] / 2);
	}

	// The glow keeps beside its chip, wherever moving them apart put it.
	return out.map(({ w: _w, h: _h, ...pull }) => ({
		...pull,
		ex: pull.side === 'top' || pull.side === 'bottom' ? pull.x : pull.ex,
		ey: pull.side === 'left' || pull.side === 'right' ? pull.y : pull.ey
	}));
}
