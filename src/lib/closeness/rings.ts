/**
 * The picture of how close someone is (./Rings.svelte), as numbers: how far
 * from the middle their two scores put them, which side they are on, and
 * where the dots of the crowd go. Pure, so it can be tested.
 *
 * It is the Map folded round its middle. The Map says which part of the
 * crowd an account is in and not how deep: both labels are found all over
 * it. So the way round is the Map's, and the way out is the label's.
 *
 * The picture is one distance, though the labeler gives two scores, because
 * the two labels are two lines across one depth: simfriends is the outer one
 * and simcluster the inner. A distance is counted in lines from the middle:
 * 0 is the middle, 1 simcluster's line, 2 simfriends' and 3 the edge.
 */

import { isOver, type Closeness } from './closeness.ts';

/** How big the picture is, in its own units, and how far out simcluster's line and simfriends' are. */
export const SIZE = 360;
export const LINES = [63, 114] as const;
/** Where the crowd's dots go: inside the one line, and between the two. */
export const CROWD: readonly Band[] = [
	[0, LINES[0] - 4],
	[LINES[0] + 5, LINES[1] - 4]
];

/**
 * How far from the middle someone is, or null when the scores don't say
 * which side of simfriends' line they are on.
 *
 * Inside simcluster's line and outside simfriends', one score is the way
 * from the line to the middle or to the edge. Between the two lines both
 * count: how far in from the one against how far out from the other, so that
 * a score of 0 for either label is exactly on its line.
 */
export function distanceOf({ scores }: Closeness): number | null {
	const { simcluster: inner, simfriends: outer } = scores;
	if (inner !== undefined && isOver(inner)) return 1 - inner;
	if (outer === undefined) return null;
	if (!isOver(outer) || inner === undefined) return 2 - outer;
	return 1 + inner / (inner - outer);
}

/** The edge of the picture, where someone outside both lines goes when the labeler has no score to place them by. */
export const EDGE = 3;

/** A stretch of the way out from the middle: where it begins and where it ends. */
export type Band = readonly [from: number, to: number];

/**
 * A distance as a radius in the picture, given the band the person's disc
 * keeps to inside simcluster's line, between the two, and outside both. The
 * bands leave the lines clear, so a disc is seen to be on one side or the
 * other however near its line the score is. On a line is inside it, as a
 * score of 0 has the label.
 */
export function radiusOf(distance: number, bands: readonly Band[]): number {
	const at = Math.min(Math.max(distance, 0), bands.length);
	const i = Math.max(Math.ceil(at) - 1, 0);
	const [from, to] = bands[i];
	return from + (to - from) * (at - i);
}

export type Point = { x: number; y: number };

/** How far round from the top a point is, clockwise, in radians. The y axis points down, as a page's does. */
const turnOf = ({ x, y }: Point) => (Math.atan2(y, x) + 2.5 * Math.PI) % (2 * Math.PI);

/** How far round from the top an angle is: to the left below 0, to the right above it. */
function fromTop(angle: number): number {
	const turn = turnOf({ x: Math.cos(angle), y: Math.sin(angle) });
	return turn > Math.PI ? turn - 2 * Math.PI : turn;
}

/** Whether someone on this side would be over the lines' names, which stand at the top. */
export const nearTop = (angle: number) => Math.abs(fromTop(angle)) < Math.PI / 3;

/** How far round the line the padlock is from someone outside it. */
const ASIDE = 0.4;

/**
 * Where on the line the padlock goes, as an angle: beside someone, on the
 * side away from the word under their disc, and clear of the names.
 */
export function besideOf(angle: number): number {
	const turn = fromTop(angle);
	const by = Math.abs(turn) + (nearTop(angle) ? ASIDE : -ASIDE);
	return (turn < 0 ? -by : by) - Math.PI / 2;
}

/** The angle from one dot to the next that spreads them evenly, as in the head of a sunflower. */
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

/** `count` dots spread evenly over a band. */
export function spread(count: number, [from, to]: Band): Point[] {
	return Array.from({ length: count }, (_, i) => {
		const r = Math.sqrt(from ** 2 + ((i + 0.5) / count) * (to ** 2 - from ** 2));
		return { x: r * Math.cos(i * GOLDEN), y: r * Math.sin(i * GOLDEN) };
	});
}

/**
 * A seat in the picture for each account on the map, in the same order: in
 * the band its label says, and as far round as it is on the map. The accounts
 * of a band are taken in order from the top and spread evenly, so a side is
 * kept and an exact angle isn't. How deep in its band an account sits means
 * nothing.
 */
export function seatsOf(places: readonly (Point & { band: number })[], bands: readonly Band[]) {
	const middle = {
		x: places.reduce((sum, { x }) => sum + x, 0) / places.length,
		y: places.reduce((sum, { y }) => sum + y, 0) / places.length
	};
	const turns = places.map(({ x, y }) => turnOf({ x: x - middle.x, y: y - middle.y }));
	const seats: Point[] = places.map(() => ({ x: 0, y: 0 }));
	bands.forEach((band, b) => {
		const here = places.flatMap((place, i) => (place.band === b ? [i] : []));
		here.sort((i, j) => turns[i] - turns[j]);
		const dots = spread(here.length, band).sort((p, q) => turnOf(p) - turnOf(q));
		here.forEach((i, at) => (seats[i] = dots[at]));
	});
	return seats;
}

/** The way, from the middle, that most of these seats lie, as an angle. Null when they lie no one way. */
export function sideOf(seats: readonly Point[]): number | null {
	let x = 0;
	let y = 0;
	for (const seat of seats) {
		const r = Math.hypot(seat.x, seat.y);
		if (!r) continue;
		x += seat.x / r;
		y += seat.y / r;
	}
	return Math.hypot(x, y) > 1e-6 ? Math.atan2(y, x) : null;
}
