/**
 * The cluster's past day as a small line, for the menus of who is around
 * (src/lib/floor/ActiveNow.svelte) and, smaller still, the buttons they
 * open from (src/lib/floor/ActiveLine.svelte): how many members were
 * active, from the consumer's `activity` samples (one every five minutes,
 * each counting the 30 minutes before it), ending on the pulse read now.
 *
 * The line is broken where samples are more than two samples' time apart,
 * as the Map's replay breaks it (src/lib/map/replay.ts): the consumer takes
 * no sample across an outage, and a line drawn over the gap would make up
 * what it didn't count.
 *
 * Pure, so it can be tested without a browser.
 */

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY_MS = 24 * HOUR;
/** How far apart the consumer takes its samples. */
export const SAMPLE_MS = 5 * MINUTE;
/** Samples further apart than this are not joined. */
export const GAP_MS = 2 * SAMPLE_MS;

export type Point = { at: number; active: number };
export type Span = { from: number; to: number };

/**
 * The day up to `now`, oldest first: the samples in it, and the pulse at its
 * end when the pulse is newer than the last sample, so the line ends on the
 * number shown beside it.
 */
export function dayLine(
	samples: readonly Point[],
	pulse: Point | null,
	now: number
): { points: Point[]; span: Span } {
	const span = { from: now - DAY_MS, to: now };
	const points = samples
		.filter((s) => s.at >= span.from && s.at <= span.to)
		.map(({ at, active }) => ({ at, active }))
		.sort((a, b) => a.at - b.at);
	const last = points.at(-1);
	if (pulse && (!last || pulse.at > last.at)) points.push({ at: pulse.at, active: pulse.active });
	return { points, span };
}

/** The line in runs of points no further apart than two samples' time. */
export function runsOf<P extends { at: number }>(points: readonly P[]): P[][] {
	const runs: P[][] = [];
	let run: P[] = [];
	for (const p of points) {
		if (run.length && p.at - run[run.length - 1].at > GAP_MS) {
			runs.push(run);
			run = [];
		}
		run.push(p);
	}
	if (run.length) runs.push(run);
	return runs;
}

/**
 * The line in runs, each thinned to about one point in so many when there
 * are more than `most`, keeping both ends of every run. The samples wobble a
 * little from one five minutes to the next, and drawn at two or three to a
 * pixel that is all the line shows; every point kept is still a sample, not
 * an average of some.
 */
export function thinRuns(points: readonly Point[], most: number): Point[][] {
	const step = Math.max(1, Math.ceil(points.length / Math.max(1, most)));
	return runsOf(points).map((run) =>
		step === 1 ? run : run.filter((_, i) => i === 0 || (run.length - 1 - i) % step === 0)
	);
}

/** How the day sits in a box: `width` by `height`, with `pad` kept clear at the top for the end's dot. */
export type Frame = { width: number; height: number; pad: number };

/** The highest count the line is drawn up to: the day's peak, and never less than 1. */
export const topOf = (points: readonly Point[]) => Math.max(1, ...points.map((p) => p.active));

/** Where a point is drawn, with nought at the foot of the box and the day's peak at the top of what `pad` leaves. */
export function place(p: Point, span: Span, frame: Frame, top: number): { x: number; y: number } {
	const x = ((p.at - span.from) / Math.max(1, span.to - span.from)) * frame.width;
	const y = frame.height - (p.active / top) * (frame.height - frame.pad);
	return { x, y };
}

const n = (v: number) => (Math.round(v * 10) / 10).toString();

/**
 * The SVG paths of the line and of the wash under it, each run of points on
 * its own (`runsOf`, `thinRuns`), so a gap is left empty, scaled to `top`. A
 * run of one point is a dot's width of line, so it still shows.
 */
export function sparkPaths(
	runs: readonly (readonly Point[])[],
	span: Span,
	frame: Frame,
	top: number
): { line: string; area: string } {
	let line = '';
	let area = '';
	for (const run of runs) {
		const at = run.map((p) => place(p, span, frame, top));
		if (at.length === 1) at.push({ x: at[0].x + 0.1, y: at[0].y });
		line += at.map((q, i) => `${i ? 'L' : 'M'}${n(q.x)} ${n(q.y)}`).join('');
		area +=
			`M${n(at[0].x)} ${n(frame.height)}` +
			at.map((q) => `L${n(q.x)} ${n(q.y)}`).join('') +
			`L${n(at[at.length - 1].x)} ${n(frame.height)}Z`;
	}
	return { line, area };
}

/** The day's lowest and highest counts, each the first time it was reached. */
export function extremes(points: readonly Point[]): { low: Point; high: Point } | null {
	if (!points.length) return null;
	let low = points[0];
	let high = points[0];
	for (const p of points) {
		if (p.active < low.active) low = p;
		if (p.active > high.active) high = p;
	}
	return { low, high };
}

/** The point nearest a moment, if there is one within two samples' time of it. */
export function nearest(points: readonly Point[], t: number): Point | null {
	let best: Point | null = null;
	for (const p of points) if (!best || Math.abs(p.at - t) < Math.abs(best.at - t)) best = p;
	return best && Math.abs(best.at - t) <= GAP_MS ? best : null;
}
