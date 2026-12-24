/**
 * The gaps between Home's rooms, as the small circles that roam them find
 * them (./crowd.ts, Roamers.svelte): which cells are open, how much of each a
 * circle has to walk in, the ways from one to another, and the walls. The
 * halls by the mark are left to the people who have the site open.
 *
 * Pure, so it can be tested without a browser.
 */

import { CELL, type Cells } from '#lib/rooms.ts';

/** The floor's grid, and which of its cells nothing stands on. */
export type Lanes = { cols: number; rows: number; open: readonly boolean[] };

/** The grid with every cell under one of `taken` shut. */
export function lanesOf(cols: number, rows: number, taken: readonly Cells[]): Lanes {
	const open = Array.from({ length: cols * rows }, () => true);
	for (const box of taken) {
		for (let r = Math.max(0, box.y); r < Math.min(rows, box.y + box.h); r++) {
			for (let c = Math.max(0, box.x); c < Math.min(cols, box.x + box.w); c++) {
				open[r * cols + c] = false;
			}
		}
	}
	return { cols, rows, open };
}

export function openCells(lanes: Lanes): number[] {
	return lanes.open.flatMap((open, i) => (open ? [i] : []));
}

export function onEdge(lanes: Lanes, i: number): boolean {
	const c = i % lanes.cols;
	const r = Math.floor(i / lanes.cols);
	return c === 0 || r === 0 || c === lanes.cols - 1 || r === lanes.rows - 1;
}

/** The open cells next to one: above, right, below and left. */
export function exits(lanes: Lanes, i: number): number[] {
	const c = i % lanes.cols;
	const r = Math.floor(i / lanes.cols);
	const out: number[] = [];
	for (const [dc, dr] of [
		[0, -1],
		[1, 0],
		[0, 1],
		[-1, 0]
	]) {
		const nc = c + dc;
		const nr = r + dr;
		if (nc < 0 || nr < 0 || nc >= lanes.cols || nr >= lanes.rows) continue;
		if (lanes.open[nr * lanes.cols + nc]) out.push(nr * lanes.cols + nc);
	}
	return out;
}

/** How near a room's wall the middle of a circle comes. */
export const WALL = 5;
/**
 * How near the floor's own edge it comes. The floor is fitted to the window
 * half a cell in from its edge (Floor.svelte), so any nearer and a circle is
 * cut by the window's.
 */
export const RIM = CELL / 2 + 3.5;

export type Point = { x: number; y: number };
/** The part of a cell the middle of a circle can be in, in the floor's units. */
export type Space = { left: number; top: number; right: number; bottom: number };

const isOpen = (lanes: Lanes, c: number, r: number) =>
	c >= 0 && r >= 0 && c < lanes.cols && r < lanes.rows && lanes.open[r * lanes.cols + c];

/** A cell less the room its walls want: up to its side where the next cell is open, and short of it where not. */
export function spaceIn(lanes: Lanes, i: number): Space {
	const c = i % lanes.cols;
	const r = Math.floor(i / lanes.cols);
	const wall = (c: number, r: number) => (isOpen(lanes, c, r) ? 0 : WALL);
	return {
		left: c * CELL + (c === 0 ? RIM : wall(c - 1, r)),
		top: r * CELL + (r === 0 ? RIM : wall(c, r - 1)),
		right: (c + 1) * CELL - (c === lanes.cols - 1 ? RIM : wall(c + 1, r)),
		bottom: (r + 1) * CELL - (r === lanes.rows - 1 ? RIM : wall(c, r + 1))
	};
}

/** The middle of the part of a cell there is to walk in. */
export function middleOf(lanes: Lanes, i: number): Point {
	const space = spaceIn(lanes, i);
	return { x: (space.left + space.right) / 2, y: (space.top + space.bottom) / 2 };
}

/** The cell a point is in, open or not. A point off the floor is in the nearest. */
export function cellAt(lanes: Lanes, point: Point): number {
	const along = (n: number, count: number) =>
		Math.min(count - 1, Math.max(0, Math.floor(n / CELL)));
	return along(point.y, lanes.rows) * lanes.cols + along(point.x, lanes.cols);
}

const clamp = (n: number, least: number, most: number) => Math.min(most, Math.max(least, n));

/**
 * A short step from a point in an open cell towards another, and where it
 * ends: short of any wall in the way, along which it slides, and round the
 * corners of the rooms.
 */
export function stepTo(lanes: Lanes, from: Point, to: Point): Point {
	const at = cellAt(lanes, from);
	const c = at % lanes.cols;
	const r = Math.floor(at / lanes.cols);
	// Most are well inside a cell, away from every wall, and there is nothing to work out.
	const inX = to.x - c * CELL;
	const inY = to.y - r * CELL;
	const inside = inX > WALL && inX < CELL - WALL && inY > WALL && inY < CELL - WALL;
	if (inside && !onEdge(lanes, at)) return to;
	const space = spaceIn(lanes, at);
	const x = clamp(
		to.x,
		isOpen(lanes, c - 1, r) ? -Infinity : space.left,
		isOpen(lanes, c + 1, r) ? Infinity : space.right
	);
	const y = clamp(
		to.y,
		isOpen(lanes, c, r - 1) ? -Infinity : space.top,
		isOpen(lanes, c, r + 1) ? Infinity : space.bottom
	);
	// Straight across a corner into a room: it goes along the wall instead.
	const next = cellAt(lanes, { x, y });
	if (!lanes.open[next]) return { x, y: clamp(y, r * CELL + WALL, (r + 1) * CELL - WALL) };
	return roundCorners(lanes, next, { x, y });
}

/** Kept as far from the corner of a room as from its walls. */
function roundCorners(lanes: Lanes, i: number, point: Point): Point {
	const c = i % lanes.cols;
	const r = Math.floor(i / lanes.cols);
	const right = point.x > (c + 0.5) * CELL;
	const low = point.y > (r + 0.5) * CELL;
	const dx = point.x - (right ? c + 1 : c) * CELL;
	const dy = point.y - (low ? r + 1 : r) * CELL;
	const far = Math.hypot(dx, dy);
	if (far >= WALL || far === 0 || isOpen(lanes, right ? c + 1 : c - 1, low ? r + 1 : r - 1)) {
		return point;
	}
	const out = WALL / far - 1;
	return { x: point.x + dx * out, y: point.y + dy * out };
}

/** How likely a circle is to keep on the way it is going where it can. */
const KEEP_ON = 0.72;

/** One of a list, by a random number. */
export const pick = <T>(items: readonly T[], rand: () => number): T =>
	items[Math.min(items.length - 1, Math.floor(rand() * items.length))];

/** The cell one step on from `to`, the way it came from `from`, if it is open. */
function ahead(lanes: Lanes, from: number, to: number): number | null {
	const c = to % lanes.cols;
	const r = Math.floor(to / lanes.cols);
	const nc = c + (c - (from % lanes.cols));
	const nr = r + (r - Math.floor(from / lanes.cols));
	return from !== to && isOpen(lanes, nc, nr) ? nr * lanes.cols + nc : null;
}

/** Where one with nowhere to be goes from `to`, having come from `from`: on, mostly, or round a corner; back only where there is no other way. */
export function nextCell(lanes: Lanes, from: number, to: number, rand: () => number): number {
	const straight = ahead(lanes, from, to);
	if (straight !== null && rand() < KEEP_ON) return straight;
	const ways = exits(lanes, to);
	const turns = ways.filter((way) => way !== from);
	const pool = turns.length ? turns : ways;
	return pool.length ? pick(pool, rand) : to;
}

/** The open cell whose lane's middle is nearest a point, or -1 on a floor with none. */
export function cellNear(lanes: Lanes, point: Point): number {
	let best = -1;
	let least = Infinity;
	lanes.open.forEach((open, i) => {
		if (!open) return;
		const at = middleOf(lanes, i);
		const far = Math.hypot(at.x - point.x, at.y - point.y);
		if (far < least) [best, least] = [i, far];
	});
	return best;
}

/**
 * The shortest way from a cell, through open cells, to the nearest that will
 * do: the cells after it, in order, ending on that one. Empty for a cell that
 * will do already, or one with no way there.
 */
export function wayTo(lanes: Lanes, from: number, will: (cell: number) => boolean): number[] {
	if (will(from)) return [];
	const back = new Map<number, number>([[from, from]]);
	const queue = [from];
	// The queue grows as it is gone through.
	for (const at of queue) {
		for (const next of exits(lanes, at)) {
			if (back.has(next)) continue;
			back.set(next, at);
			if (will(next)) {
				const way = [next];
				for (let step = at; step !== from; step = back.get(step)!) way.unshift(step);
				return way;
			}
			queue.push(next);
		}
	}
	return [];
}

/** The shortest way from a cell to the floor's edge. */
export const wayOut = (lanes: Lanes, from: number): number[] =>
	wayTo(lanes, from, (cell) => onEdge(lanes, cell));

/** Every cell within so many steps of one, and how many steps off each is. */
export function within(lanes: Lanes, from: number, steps: number): Map<number, number> {
	const far = new Map([[from, 0]]);
	// A map's own entries are gone through as they are added.
	for (const [at, n] of far) {
		if (n === steps) continue;
		for (const next of exits(lanes, at)) if (!far.has(next)) far.set(next, n + 1);
	}
	return far;
}

/** A random source that gives the same numbers for the same seed, for tests. */
export function seeded(seed: number): () => number {
	let s = seed >>> 0;
	return () => {
		s = (s + 0x6d2b79f5) >>> 0;
		let t = s;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}
