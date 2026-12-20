/**
 * How round is a line someone drew? Pure arithmetic on the points of the
 * stroke, so the same drawing always gets the same score.
 *
 * The stroke is walked at an even pace (so drawing slowly in one place
 * doesn't weigh more), the circle that best fits it is found, anything drawn
 * past one full turn is ignored, and the score comes from two things: how
 * far the line strays from that circle, and how much of the turn it covers.
 */

export type Point = { x: number; y: number };

export type Circle = { cx: number; cy: number; r: number };

export type CircleResult =
	| {
			ok: true;
			/** 0 to 100, to one decimal. */
			score: number;
			circle: Circle;
			/** How far the line strays from the circle, as a share of its radius (root mean square). */
			wobble: number;
			/** How much of a full turn was drawn, 0 to 1. */
			turn: number;
	  }
	| { ok: false; reason: 'short' | 'small' | 'line' };

/** Under this much line there is nothing to judge, in pixels. */
const MIN_LENGTH = 120;
/** A circle smaller than this across is a dot. */
const MIN_RADIUS = 24;
const SAMPLES = 180;

export const pathLength = (points: readonly Point[]): number =>
	points.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - points[i].x, p.y - points[i].y), 0);

/** The same line as points an even `step` apart along it, ends included. */
export function resample(points: readonly Point[], step: number): Point[] {
	if (points.length < 2 || step <= 0) return [...points];
	const out: Point[] = [points[0]];
	let need = step;
	for (let i = 1; i < points.length; i++) {
		let from = points[i - 1];
		const to = points[i];
		let left = Math.hypot(to.x - from.x, to.y - from.y);
		while (left >= need && left > 0) {
			const t = need / left;
			from = { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t };
			out.push(from);
			left -= need;
			need = step;
		}
		need -= left;
	}
	const last = points[points.length - 1];
	const end = out[out.length - 1];
	if (Math.hypot(last.x - end.x, last.y - end.y) > step * 0.25) out.push(last);
	return out;
}

/**
 * The circle that fits the points best by least squares (the Kåsa fit:
 * linear, exact for points on a circle), or null where they lie on a line
 * and no circle is better than another.
 */
export function fitCircle(points: readonly Point[]): Circle | null {
	const n = points.length;
	if (n < 3) return null;
	const mx = points.reduce((sum, p) => sum + p.x, 0) / n;
	const my = points.reduce((sum, p) => sum + p.y, 0) / n;
	let sxx = 0;
	let syy = 0;
	let sxy = 0;
	let sxz = 0;
	let syz = 0;
	let sz = 0;
	for (const p of points) {
		const x = p.x - mx;
		const y = p.y - my;
		const z = x * x + y * y;
		sxx += x * x;
		syy += y * y;
		sxy += x * y;
		sxz += x * z;
		syz += y * z;
		sz += z;
	}
	// Centred on the mean, the sums of x and of y are zero, which leaves two equations in two unknowns.
	const det = sxx * syy - sxy * sxy;
	if (Math.abs(det) < 1e-9 * Math.max(1, sxx * syy)) return null;
	const a = (sxz * syy - syz * sxy) / (2 * det);
	const b = (syz * sxx - sxz * sxy) / (2 * det);
	const r = Math.sqrt(a * a + b * b + sz / n);
	return Number.isFinite(r) ? { cx: a + mx, cy: b + my, r } : null;
}

/** How far round a centre a line goes, as a signed angle: each point's turn from the one before, added up. */
function turns(points: readonly Point[], centre: Circle): number[] {
	const out = [0];
	let sum = 0;
	let before = Math.atan2(points[0].y - centre.cy, points[0].x - centre.cx);
	for (let i = 1; i < points.length; i++) {
		const now = Math.atan2(points[i].y - centre.cy, points[i].x - centre.cx);
		let d = now - before;
		if (d > Math.PI) d -= 2 * Math.PI;
		else if (d <= -Math.PI) d += 2 * Math.PI;
		sum += d;
		out.push(sum);
		before = now;
	}
	return out;
}

/** The score for a wobble and a share of the turn: a clean full circle is 100, and it falls faster the worse it gets. */
export function scoreFor(wobble: number, turn: number): number {
	const round = Math.max(0, Math.min(1, 1 - 3.2 * wobble - 14 * wobble * wobble));
	const closed = Math.max(0, Math.min(1, turn)) ** 1.5;
	return Math.round(1000 * round * closed) / 10;
}

export function scoreCircle(raw: readonly Point[]): CircleResult {
	const length = pathLength(raw);
	if (raw.length < 8 || length < MIN_LENGTH) return { ok: false, reason: 'short' };
	let points = resample(raw, Math.max(1, length / SAMPLES));
	let circle = fitCircle(points);
	if (!circle) return { ok: false, reason: 'line' };

	// Whatever was drawn after coming all the way round is not part of the circle.
	let swept = turns(points, circle);
	const full = swept.findIndex((angle) => Math.abs(angle) >= 2 * Math.PI);
	if (full > 0 && full < points.length - 1) {
		points = points.slice(0, full + 1);
		circle = fitCircle(points) ?? circle;
		swept = turns(points, circle);
	}
	// A line bent a little fits a huge circle it covers a sliver of.
	const turn = Math.min(1, Math.abs(swept[swept.length - 1]) / (2 * Math.PI));
	if (turn < 0.2) return { ok: false, reason: 'line' };
	if (circle.r < MIN_RADIUS) return { ok: false, reason: 'small' };

	const { cx, cy, r } = circle;
	const wobble =
		Math.sqrt(
			points.reduce((sum, p) => sum + (Math.hypot(p.x - cx, p.y - cy) - r) ** 2, 0) / points.length
		) / r;
	return { ok: true, score: scoreFor(wobble, turn), circle, wobble, turn };
}

/** A word on a score, for under the number. */
export function verdictFor(score: number): string {
	if (score >= 97) return 'Compass in your pocket?';
	if (score >= 92) return 'Very round.';
	if (score >= 85) return 'A good circle.';
	if (score >= 70) return 'Roundish.';
	if (score >= 45) return 'More of a potato.';
	return 'Abstract.';
}
