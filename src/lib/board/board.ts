/**
 * The whiteboard's arithmetic: its size, its tools, how a line drawn with a
 * mouse or a finger becomes the few points kept for it, and where the window
 * sits over the board. Pure, so it can be tested without a browser.
 *
 * The board is a fixed rectangle in units of its own, 150 cells across and
 * 100 down, a cell being 40 units as on the floor. At 1× zoom a unit is a
 * CSS pixel. Everything kept is in whole units, since records hold integers.
 */

import type { Drawing, Ink, Note, NoteColor, Stroke } from '#lib/data/types.ts';
import { CELL } from '#lib/rooms.ts';

export const BOARD = { w: 150 * CELL, h: 100 * CELL } as const;

/** A sticky note's side. */
export const NOTE = 6 * CELL;

export const INKS: readonly Ink[] = ['ink', 'data-1', 'data-2', 'data-3', 'data-4'];
export const NOTE_COLORS: readonly NoteColor[] = ['data-1', 'data-2', 'data-3', 'data-4'];

export type Tool = Stroke['tool'];

/**
 * The sizes each tool offers, and the range a stroke's width is held to
 * when it is read, so nobody can lay a marker line as wide as the board.
 */
export const WIDTHS: Record<
	Tool,
	{ offered: readonly number[]; range: readonly [number, number] }
> = {
	marker: { offered: [4, 8, 16], range: [2, 48] },
	eraser: { offered: [24, 64, 160], range: [8, 240] }
};

/** The most points one stroke keeps (x, y pairs), and the most strokes one record holds. */
export const MAX_PAIRS = 1000;
const MAX_STROKES = 64;

/**
 * Strokes wait this long after the last one before they are written, so
 * that a word written by hand is one record and not a dozen. A record is
 * also written once it holds this many numbers.
 */
export const QUIET_MS = 1500;
const BATCH_NUMBERS = 6000;

/** Whether strokes waiting to be written should go now rather than wait for a pause. */
export const batchFull = (strokes: readonly Stroke[]) =>
	strokes.length >= MAX_STROKES ||
	strokes.reduce((sum, s) => sum + s.points.length, 0) >= BATCH_NUMBERS;

export type Pt = { x: number; y: number };

export type Box = { x: number; y: number; w: number; h: number };

/* ── A line, from drawn to kept ── */

/**
 * The part of the segment a→b that lies on the board, as the share of the
 * way along it where that part starts and ends, or null if none does
 * (Liang and Barsky's clipping).
 */
function clipSegment(a: Pt, b: Pt, w: number, h: number): [number, number] | null {
	let t0 = 0;
	let t1 = 1;
	const dx = b.x - a.x;
	const dy = b.y - a.y;
	const edges: [number, number][] = [
		[-dx, a.x],
		[dx, w - a.x],
		[-dy, a.y],
		[dy, h - a.y]
	];
	for (const [p, q] of edges) {
		if (p === 0) {
			if (q < 0) return null;
			continue;
		}
		const r = q / p;
		if (p < 0) {
			if (r > t1) return null;
			if (r > t0) t0 = r;
		} else {
			if (r < t0) return null;
			if (r < t1) t1 = r;
		}
	}
	return [t0, t1];
}

/**
 * The parts of a line that lie on the board, each a run of its own. A run
 * ends where the line goes off the edge and the next starts where it comes
 * back, both exactly on the edge, so nothing is kept off the board and
 * nothing is drawn along its edge.
 */
export function clipRuns(points: readonly Pt[], w: number = BOARD.w, h: number = BOARD.h): Pt[][] {
	const inside = (p: Pt) => p.x >= 0 && p.x <= w && p.y >= 0 && p.y <= h;
	if (!points.length) return [];
	const runs: Pt[][] = [];
	let run: Pt[] | null = inside(points[0]) ? [points[0]] : null;
	for (let i = 1; i < points.length; i++) {
		const a = points[i - 1];
		const b = points[i];
		const part = clipSegment(a, b, w, h);
		if (!part) {
			if (run) runs.push(run);
			run = null;
			continue;
		}
		const [t0, t1] = part;
		const at = (t: number): Pt =>
			t === 1 ? b : { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
		if (!run) run = [at(t0)];
		run.push(at(t1));
		if (t1 < 1) {
			runs.push(run);
			run = null;
		}
	}
	if (run) runs.push(run);
	return runs;
}

/** The square of how far p is from the segment a–b. */
function distance2(p: Pt, a: Pt, b: Pt): number {
	const dx = b.x - a.x;
	const dy = b.y - a.y;
	const len2 = dx * dx + dy * dy;
	const t = len2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2)) : 0;
	const x = a.x + t * dx - p.x;
	const y = a.y + t * dy - p.y;
	return x * x + y * y;
}

/**
 * The same line with the points that make no difference left out: none of
 * those left out is further than `tolerance` from the line through the
 * points kept (Ramer, Douglas and Peucker's simplification).
 */
export function simplify(points: readonly Pt[], tolerance: number): Pt[] {
	if (points.length < 3 || tolerance <= 0) return [...points];
	const keep = new Uint8Array(points.length);
	keep[0] = keep[points.length - 1] = 1;
	const limit = tolerance * tolerance;
	const stack: [number, number][] = [[0, points.length - 1]];
	while (stack.length) {
		const [first, last] = stack.pop()!;
		let index = -1;
		let most = limit;
		for (let i = first + 1; i < last; i++) {
			const d = distance2(points[i], points[first], points[last]);
			if (d > most) {
				index = i;
				most = d;
			}
		}
		if (index > 0) {
			keep[index] = 1;
			stack.push([first, index], [index, last]);
		}
	}
	return points.filter((_, i) => keep[i]);
}

/**
 * A line as it was drawn, in board units and as finely as the pointer gave
 * it, made into what is kept: the parts on the board, without the points
 * the eye would not miss, in whole units, and cut into pieces of at most
 * MAX_PAIRS points that meet end to end. `tolerance` is how far, in board
 * units, the kept line may stray from the drawn one; half a screen pixel at
 * the zoom it was drawn at is plenty.
 */
export function keepLine(drawn: readonly Pt[], tolerance: number): number[][] {
	const out: number[][] = [];
	for (const run of clipRuns(drawn)) {
		const flat: number[] = [];
		for (const p of simplify(run, tolerance)) {
			const x = Math.round(p.x);
			const y = Math.round(p.y);
			const n = flat.length;
			if (n && flat[n - 2] === x && flat[n - 1] === y) continue;
			flat.push(x, y);
		}
		if (!flat.length) continue;
		const step = (MAX_PAIRS - 1) * 2;
		let i = 0;
		do {
			out.push(flat.slice(i, i + MAX_PAIRS * 2));
			i += step;
		} while (i + 2 < flat.length);
	}
	return out;
}

/**
 * A stroke's points as a smooth path, in SVG path data (which a canvas's
 * Path2D reads too): curves through the midpoints between the points. A
 * single point has no path; it is drawn as a dot.
 */
export function pathData(points: readonly number[]): string {
	const n = Math.floor(points.length / 2);
	if (n < 2) return '';
	let d = `M${points[0]} ${points[1]}`;
	for (let i = 1; i < n - 1; i++) {
		const x = points[i * 2];
		const y = points[i * 2 + 1];
		d += `Q${x} ${y} ${(x + points[i * 2 + 2]) / 2} ${(y + points[i * 2 + 3]) / 2}`;
	}
	return `${d}L${points[n * 2 - 2]} ${points[n * 2 - 1]}`;
}

/** The rectangle round a stroke's points, `pad` out on every side. */
export function boundsOf(points: readonly number[], pad = 0): Box {
	let x0 = Infinity;
	let y0 = Infinity;
	let x1 = -Infinity;
	let y1 = -Infinity;
	for (let i = 0; i + 1 < points.length; i += 2) {
		x0 = Math.min(x0, points[i]);
		x1 = Math.max(x1, points[i]);
		y0 = Math.min(y0, points[i + 1]);
		y1 = Math.max(y1, points[i + 1]);
	}
	if (x0 > x1) return { x: 0, y: 0, w: 0, h: 0 };
	return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + 2 * pad, h: y1 - y0 + 2 * pad };
}

/** The rectangle round everything on the board that can be seen, or null on an empty board. */
export function contentBox(drawings: readonly Drawing[], notes: readonly Note[]): Box | null {
	const boxes: Box[] = notes.map((n) => ({ x: n.x, y: n.y, w: NOTE, h: NOTE }));
	for (const drawing of drawings)
		for (const stroke of drawing.strokes)
			if (stroke.tool === 'marker') boxes.push(boundsOf(stroke.points, stroke.width / 2));
	if (!boxes.length) return null;
	const x = Math.min(...boxes.map((b) => b.x));
	const y = Math.min(...boxes.map((b) => b.y));
	const right = Math.max(...boxes.map((b) => b.x + b.w));
	const bottom = Math.max(...boxes.map((b) => b.y + b.h));
	return { x, y, w: right - x, h: bottom - y };
}

/** Whether a point is within `reach` of a stroke's line. */
function onLine(points: readonly number[], p: Pt, reach: number): boolean {
	const box = boundsOf(points, reach);
	if (p.x < box.x || p.x > box.x + box.w || p.y < box.y || p.y > box.y + box.h) return false;
	const at = (i: number): Pt => ({ x: points[i], y: points[i + 1] });
	for (let i = 0; i + 1 < points.length; i += 2) {
		const next = i + 3 < points.length ? at(i + 2) : at(i);
		if (distance2(p, at(i), next) <= reach * reach) return true;
	}
	return false;
}

/**
 * The drawing whose ink is on top at a point on the board, or within `slack`
 * of it, since a line is thin and a finger isn't. Null where there is no
 * ink, or where it has been rubbed out since.
 */
export function drawingAt(drawings: readonly Drawing[], p: Pt, slack = 0): Drawing | null {
	for (const drawing of [...drawings].reverse())
		for (const { tool, points, width } of [...drawing.strokes].reverse()) {
			if (tool === 'eraser' && onLine(points, p, width / 2)) return null;
			if (tool === 'marker' && onLine(points, p, width / 2 + slack)) return drawing;
		}
	return null;
}

/* ── Notes ── */

/** Where a note can go: wholly on the board, in whole units. */
export const placeNote = (x: number, y: number): Pt => ({
	x: Math.round(Math.max(0, Math.min(BOARD.w - NOTE, x))),
	y: Math.round(Math.max(0, Math.min(BOARD.h - NOTE, y)))
});

/** How big a note's writing is, in board units: smaller the more there is of it, so that it fits. */
export function noteFont(text: string): number {
	const length = [...text].length;
	const lines = text.split('\n').length;
	if (length <= 30 && lines <= 3) return 30;
	if (length <= 80 && lines <= 5) return 22;
	return 17;
}

/* ── The window over the board ── */

/** Where the board sits in the window: a board point (x, y) is drawn at (x·k + view.x, y·k + view.y). */
export type View = { x: number; y: number; k: number };

export const MAX_ZOOM = 4;

/** The furthest out the window goes: far enough to see the whole board, with a margin. */
export const minZoom = (width: number, height: number) =>
	Math.min(1, 0.9 * Math.min(width / BOARD.w, height / BOARD.h));

/** The board point under a point in the window. */
export const toBoard = (view: View, x: number, y: number): Pt => ({
	x: (x - view.x) / view.k,
	y: (y - view.y) / view.k
});

/**
 * A view held to what makes sense: no further in than MAX_ZOOM, no further
 * out than the whole board, and never so far over that the board is more
 * than half out of the window.
 */
export function clampView(view: View, width: number, height: number): View {
	const k = Math.min(MAX_ZOOM, Math.max(minZoom(width, height), view.k));
	const axis = (at: number, size: number, port: number) =>
		Math.min(port / 2, Math.max(port / 2 - size * k, at));
	return { k, x: axis(view.x, BOARD.w, width), y: axis(view.y, BOARD.h, height) };
}

/** The view zoomed by `factor`, keeping the board point under (x, y) where it is. */
export function zoomAround(
	view: View,
	factor: number,
	x: number,
	y: number,
	width: number,
	height: number
): View {
	const k = Math.min(MAX_ZOOM, Math.max(minZoom(width, height), view.k * factor));
	const f = k / view.k;
	return clampView({ k, x: x - (x - view.x) * f, y: y - (y - view.y) * f }, width, height);
}

/**
 * The view that shows a rectangle of the board whole and centred, `pad`
 * clear round it, but no closer than `most`. `at` is how far down the
 * window its middle goes, as a share: a half is the middle.
 */
export function frameBox(
	box: Box,
	width: number,
	height: number,
	pad = 0,
	most = 1,
	at = 0.5
): View {
	const k = Math.min(
		most,
		(width - 2 * pad) / Math.max(1, box.w),
		(height - 2 * pad) / Math.max(1, box.h)
	);
	const view = {
		k: Math.max(minZoom(width, height), k),
		x: 0,
		y: 0
	};
	view.x = width / 2 - (box.x + box.w / 2) * view.k;
	view.y = height * at - (box.y + box.h / 2) * view.k;
	return clampView(view, width, height);
}

/** Where to look when the board opens: at everything on it, or at its middle when there is nothing yet. */
export function openingView(
	drawings: readonly Drawing[],
	notes: readonly Note[],
	width: number,
	height: number
): View {
	const box = contentBox(drawings, notes);
	if (box) return frameBox(box, width, height, CELL, 1);
	return clampView(
		{ k: 1, x: width / 2 - BOARD.w / 2, y: height / 2 - BOARD.h / 2 },
		width,
		height
	);
}
