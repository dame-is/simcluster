/**
 * Where the bridges go on the Map's ground: from the middle of one
 * community's accounts toward the middle of another's, kept off both ends
 * so the bridge spans the ground between them. Built planks are laid from
 * both banks at once, meeting in the middle. Pure, so it can be tested.
 */

import { TEAMS, type Team } from './board.ts';

export type Point = { x: number; y: number };
export type Segment = { x1: number; y1: number; x2: number; y2: number };

/** The mean place of each team's accounts. A team with nobody on the ground has no centre. */
export function centres(
	x: readonly number[],
	y: readonly number[],
	teamAt: (i: number) => Team | null
): Partial<Record<Team, Point>> {
	const sums = new Map<Team, { x: number; y: number; n: number }>();
	x.forEach((px, i) => {
		const team = teamAt(i);
		if (!team) return;
		const s = sums.get(team) ?? { x: 0, y: 0, n: 0 };
		s.x += px;
		s.y += y[i];
		s.n += 1;
		sums.set(team, s);
	});
	const out: Partial<Record<Team, Point>> = {};
	for (const team of TEAMS) {
		const s = sums.get(team);
		if (s) out[team] = { x: s.x / s.n, y: s.y / s.n };
	}
	return out;
}

/** The bridge between two centres, with `inset` of the distance left off each end. */
export function span(a: Point, b: Point, inset = 0.24): Segment {
	const dx = b.x - a.x;
	const dy = b.y - a.y;
	return {
		x1: a.x + dx * inset,
		y1: a.y + dy * inset,
		x2: b.x - dx * inset,
		y2: b.y - dy * inset
	};
}

/**
 * The parts of a bridge built so far, `done` from 0 to 1: one from each end,
 * each half of that. Nothing built gives no parts.
 */
export function built(s: Segment, done: number): Segment[] {
	const p = Math.max(0, Math.min(1, done));
	if (p === 0) return [];
	const mx = s.x1 + ((s.x2 - s.x1) * p) / 2;
	const my = s.y1 + ((s.y2 - s.y1) * p) / 2;
	const nx = s.x2 - ((s.x2 - s.x1) * p) / 2;
	const ny = s.y2 - ((s.y2 - s.y1) * p) / 2;
	return [
		{ x1: s.x1, y1: s.y1, x2: mx, y2: my },
		{ x1: s.x2, y1: s.y2, x2: nx, y2: ny }
	];
}

export const middle = (s: Segment): Point => ({ x: (s.x1 + s.x2) / 2, y: (s.y1 + s.y2) / 2 });
