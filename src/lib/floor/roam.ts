/**
 * The cluster out on the network, drawn on Home as small plain circles that
 * walk the gaps between the rooms and the strip round the edge of the
 * floor: one for each of the cluster's accounts the consumer counts as
 * active in the last half hour (src/lib/simcluster/pulse.svelte.ts). The
 * number is real; where they walk is not. Nothing ties a circle to anyone,
 * and nothing about who they are is read for them.
 *
 * The halls by the mark are left to the people who have the site open, so
 * the gaps are the network and the halls are here.
 *
 * This is the arithmetic: which cells are open, how a circle goes from one
 * to the next, and where it is at a moment. A circle mostly keeps on the way
 * it is going, turns at a crossing now and then, comes back only at a dead
 * end, and stops for a while here and there. One that is someone leaving
 * the site walks the shortest way to the floor's edge instead (`walkOff`).
 * Pure, so it can be tested without a browser; the drawing is Roamers.svelte.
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

/** Every open cell. */
export function openCells(lanes: Lanes): number[] {
	return lanes.open.flatMap((open, i) => (open ? [i] : []));
}

/** Whether a cell is on the floor's edge. */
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

/**
 * The middle of a cell's lane, in the floor's units. On the floor's edge it
 * is a fifth of a cell in from the middle, towards the rooms: the floor is
 * fitted to the window half a cell in from its edge (Floor.svelte), so the
 * edge's own middle is where the window ends.
 */
export function middleOf(lanes: Lanes, i: number): { x: number; y: number } {
	const c = i % lanes.cols;
	const r = Math.floor(i / lanes.cols);
	const along = (n: number, last: number) => (n === 0 ? 0.7 : n === last ? last + 0.3 : n + 0.5);
	return { x: along(c, lanes.cols - 1) * CELL, y: along(r, lanes.rows - 1) * CELL };
}

/** How long a circle takes to cross a cell, in milliseconds: from a stroll to an amble. */
export const PACE: [number, number] = [1100, 2400];
/** How far from a lane's middle a circle walks, either way, so that two in one lane are not in single file. */
export const SIDE = 6;
/** How likely a circle is to keep on the way it is going where it can. */
const KEEP_ON = 0.72;
/** How likely it is to stop at a cell, and for how long. */
const STOP = 0.1;
const STAND: [number, number] = [800, 4000];

export type Roamer = {
	/** The cell it is leaving, and the one it is going to. */
	from: number;
	to: number;
	/** When it set off, how long it takes to get there, and how long it stands there after. */
	start: number;
	leg: number;
	rest: number;
	/** How long a cell takes it. */
	pace: number;
	/** How far from the lane's middle it walks. */
	dx: number;
	dy: number;
	/** For one walking off: the cells still to go after `to`, in order. It stands at the last. */
	route?: readonly number[];
};

const pick = <T>(items: readonly T[], rand: () => number) =>
	items[Math.min(items.length - 1, Math.floor(rand() * items.length))];

/** A circle setting off from a cell at a moment, towards one next to it. */
export function setOff(lanes: Lanes, at: number, now: number, rand: () => number): Roamer {
	const pace = PACE[0] + rand() * (PACE[1] - PACE[0]);
	const ways = exits(lanes, at);
	return {
		from: at,
		to: ways.length ? pick(ways, rand) : at,
		start: now,
		leg: pace,
		rest: 0,
		pace,
		dx: (rand() * 2 - 1) * SIDE,
		dy: (rand() * 2 - 1) * SIDE
	};
}

/** The cell one step on from `to`, the way it came from `from`, if it is open. */
function ahead(lanes: Lanes, from: number, to: number): number | null {
	const c = to % lanes.cols;
	const r = Math.floor(to / lanes.cols);
	const nc = c + (c - (from % lanes.cols));
	const nr = r + (r - Math.floor(from / lanes.cols));
	if (from === to || nc < 0 || nr < 0 || nc >= lanes.cols || nr >= lanes.rows) return null;
	const next = nr * lanes.cols + nc;
	return lanes.open[next] ? next : null;
}

/** Its next leg, from where it has got to: on, mostly, or round a corner; back only where there is no other way. */
export function onward(lanes: Lanes, roamer: Roamer, rand: () => number): Roamer {
	const start = roamer.start + roamer.leg + roamer.rest;
	if (roamer.route) {
		const [next = roamer.to, ...route] = roamer.route;
		return { ...roamer, from: roamer.to, to: next, start, leg: roamer.pace, rest: 0, route };
	}
	const straight = ahead(lanes, roamer.from, roamer.to);
	let to: number;
	if (straight !== null && rand() < KEEP_ON) to = straight;
	else {
		const ways = exits(lanes, roamer.to);
		const turns = ways.filter((way) => way !== roamer.from);
		const pool = turns.length ? turns : ways;
		to = pool.length ? pick(pool, rand) : roamer.to;
	}
	const rest = rand() < STOP ? STAND[0] + rand() * (STAND[1] - STAND[0]) : 0;
	return { ...roamer, from: roamer.to, to, start, leg: roamer.pace, rest };
}

/**
 * The same circle at a later moment: every leg it has finished since taken.
 * One left far behind, as in a tab that was put away, sets off afresh from
 * where it got to rather than walking every leg it missed.
 */
export function catchUp(lanes: Lanes, roamer: Roamer, now: number, rand: () => number): Roamer {
	let at = roamer;
	if (now - (at.start + at.leg + at.rest) > 10 * at.pace) {
		at = { ...at, start: now - at.leg - at.rest };
	}
	while (now >= at.start + at.leg + at.rest) at = onward(lanes, at, rand);
	return at;
}

/** Where it is at a moment, in the floor's units. */
export function whereAt(lanes: Lanes, roamer: Roamer, now: number): { x: number; y: number } {
	const a = middleOf(lanes, roamer.from);
	const b = middleOf(lanes, roamer.to);
	const t = Math.min(1, Math.max(0, (now - roamer.start) / roamer.leg));
	return { x: a.x + (b.x - a.x) * t + roamer.dx, y: a.y + (b.y - a.y) * t + roamer.dy };
}

/** The open cell whose lane's middle is nearest a point, or -1 on a floor with none. */
export function cellNear(lanes: Lanes, point: { x: number; y: number }): number {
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
 * The shortest way from a cell to the floor's edge, through open cells: the
 * cells after it, in order, ending on the edge. Empty for a cell on the edge
 * already, or one with no way there.
 */
export function wayOut(lanes: Lanes, from: number): number[] {
	if (onEdge(lanes, from)) return [];
	const back = new Map<number, number>([[from, from]]);
	const queue = [from];
	while (queue.length) {
		const at = queue.shift()!;
		for (const next of exits(lanes, at)) {
			if (back.has(next)) continue;
			back.set(next, at);
			if (onEdge(lanes, next)) {
				const way = [next];
				for (let step = at; step !== from; step = back.get(step)!) way.unshift(step);
				return way;
			}
			queue.push(next);
		}
	}
	return [];
}

/**
 * Someone leaving, as a circle: from a cell, at a brisk walk and without
 * stopping, along the shortest way to the floor's edge, where it stands.
 * When it gets there is `offAt`.
 */
export function walkOff(lanes: Lanes, at: number, now: number, rand: () => number): Roamer {
	const [to = at, ...route] = wayOut(lanes, at);
	return {
		from: at,
		to,
		start: now,
		leg: PACE[0],
		rest: 0,
		pace: PACE[0],
		dx: (rand() * 2 - 1) * SIDE,
		dy: (rand() * 2 - 1) * SIDE,
		route
	};
}

/** When one walking off reaches the end of its way. */
export function offAt(roamer: Roamer): number {
	return roamer.start + roamer.leg * (1 + (roamer.route?.length ?? 0));
}

/** Which of them is nearest a point at a moment: its place in the list, or -1 for none. */
export function nearestOf(
	lanes: Lanes,
	roamers: readonly Roamer[],
	point: { x: number; y: number },
	now: number
): number {
	let best = -1;
	let least = Infinity;
	roamers.forEach((roamer, i) => {
		const at = whereAt(lanes, roamer, now);
		const far = Math.hypot(at.x - point.x, at.y - point.y);
		if (far < least) [best, least] = [i, far];
	});
	return best;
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
