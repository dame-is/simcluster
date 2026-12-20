/**
 * The replay layer's arithmetic: the week the bar covers, the activity line
 * drawn on it and the stretches without one, the hours the interactions are
 * read in, and which of them are marks on the map at a given moment.
 *
 * Everything here is pure and works in milliseconds since 1970, UTC. The
 * reading is in stored.ts and the playing in replay.svelte.ts.
 */

import { DAY_KIND_ROW } from './networkDays.ts';
import { LIVE_KINDS, liveShows, type LiveChoice, type LiveHeard, type LiveKind } from './live.ts';

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/** How far back the bar goes: as far as `flows` keeps interactions. */
export const WEEK_MS = 7 * DAY;
/** The interactions are read an hour at a time, on the hour (UTC). */
export const WINDOW_MS = HOUR;
/** The consumer samples activity every five minutes. */
export const SAMPLE_MS = 5 * MINUTE;
/** A missing sample longer than this breaks the line. */
const LINE_GAP_MS = 2 * SAMPLE_MS;

/** The kinds the replay reads, as `flows` names them. Never blocks. */
export const REPLAY_ROW_KINDS: readonly string[] = LIVE_KINDS.map((k) => DAY_KIND_ROW[k]);
const KIND_OF_ROW = new Map<string, LiveKind>(LIVE_KINDS.map((k) => [DAY_KIND_ROW[k], k]));

/** One of the kinds the replay shows, from the database's name for it, or null for any other. */
export const replayKindOf = (row: string): LiveKind | null => KIND_OF_ROW.get(row) ?? null;

/**
 * How fast the replay plays, in replay time for each second: a minute, five
 * or fifteen. At the rate measured on 20 December 2026 (976 interactions
 * between tracked accounts in the hour from 15:00 UTC), a minute a second
 * shows about 16 a second.
 */
export const SPEEDS = [
	{ id: '1', perSecond: MINUTE, label: '1 min a second' },
	{ id: '5', perSecond: 5 * MINUTE, label: '5 min a second' },
	{ id: '15', perSecond: 15 * MINUTE, label: '15 min a second' }
] as const;
export type Speed = (typeof SPEEDS)[number];

/** How long, in real time, a mark stays on the map while the replay plays. */
export const MARK_REAL_MS = 2000;
/** The most marks on the map at once. */
export const MOST_REPLAY_MARKS = 60;

/** The replay time a mark covers at a speed: what the map shows behind the playhead. */
export const trailOf = (speed: Speed) => (speed.perSecond * MARK_REAL_MS) / 1000;

export type Span = { from: number; to: number };

/** The week the bar covers, ending at `now`, to the minute. */
export function weekOf(now: number): Span {
	const to = Math.floor(now / MINUTE) * MINUTE;
	return { from: to - WEEK_MS, to };
}

export const clampTo = (t: number, span: Span) => Math.min(span.to, Math.max(span.from, t));

/** Where the playhead starts when the address names no moment: an hour before the end. */
export const startOf = (span: Span) => clampTo(span.to - HOUR, span);

/** The start of the hour a moment falls in. */
export const windowOf = (t: number) => Math.floor(t / WINDOW_MS) * WINDOW_MS;

/** The hours the map needs read to show the moment `at`: those the trail behind it crosses, and the next while playing. */
export function windowsFor(at: number, trail: number, playing: boolean, span: Span): number[] {
	const first = windowOf(Math.max(span.from, at - trail));
	const last = windowOf(Math.min(span.to, at + (playing ? WINDOW_MS : 0)));
	const out: number[] = [];
	for (let w = first; w <= last; w += WINDOW_MS) out.push(w);
	return out;
}

/* ── The address ── */

/** A moment in the address: `2026-12-19T14:05Z`, to the minute, UTC. */
export function atParam(t: number): string {
	return new Date(Math.floor(t / MINUTE) * MINUTE).toISOString().slice(0, 16) + 'Z';
}

/** The moment the address names, kept inside the week, or null if it names none. */
export function atAsked(param: string, span: Span): number | null {
	if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z$/.test(param)) return null;
	const t = Date.parse(param);
	return Number.isFinite(t) ? clampTo(t, span) : null;
}

/* ── The activity line ── */

export type Sample = { at: number; active: number; members: number };
export type Outage = { started: number; ended: number; note: string | null };

/** The line in runs of samples no further apart than two samples' time: a longer gap breaks it. */
export function lineRuns(samples: readonly Sample[]): Sample[][] {
	const runs: Sample[][] = [];
	let run: Sample[] = [];
	for (const s of samples) {
		if (run.length && s.at - run[run.length - 1].at > LINE_GAP_MS) {
			runs.push(run);
			run = [];
		}
		run.push(s);
	}
	if (run.length) runs.push(run);
	return runs;
}

/** The SVG path of the line, on a box `width` by `height`, scaled to `top` members active. */
export function linePath(
	samples: readonly Sample[],
	span: Span,
	width: number,
	height: number,
	top: number
): string {
	const x = (t: number) => (((t - span.from) / (span.to - span.from)) * width).toFixed(1);
	const y = (n: number) => (height - (n / Math.max(1, top)) * height).toFixed(1);
	return lineRuns(samples.filter((s) => s.at >= span.from && s.at <= span.to))
		.map((run) => run.map((s, i) => `${i ? 'L' : 'M'}${x(s.at)} ${y(s.active)}`).join(''))
		.join('');
}

/** Where the week has no activity line yet: from the bar's start to the first sample, if that is later. */
export function beforeLine(samples: readonly Sample[], span: Span): Span | null {
	const first = samples.find((s) => s.at >= span.from);
	const until = first ? first.at : span.to;
	return until - span.from > LINE_GAP_MS ? { from: span.from, to: until } : null;
}

/** The outages that fall in the week, cut to it. */
export function outagesIn(outages: readonly Outage[], span: Span): Outage[] {
	return outages
		.filter((o) => o.ended > span.from && o.started < span.to)
		.map((o) => ({
			...o,
			started: Math.max(o.started, span.from),
			ended: Math.min(o.ended, span.to)
		}))
		.sort((a, b) => a.started - b.started);
}

/** The outage a moment falls in, if any. */
export const outageAt = (outages: readonly Outage[], t: number) =>
	outages.find((o) => t >= o.started && t < o.ended) ?? null;

/** The last sample at or before `t`, if it is no more than two samples' time old. */
export function sampleAt(samples: readonly Sample[], t: number): Sample | null {
	let lo = 0;
	let hi = samples.length - 1;
	let found = -1;
	while (lo <= hi) {
		const mid = (lo + hi) >> 1;
		if (samples[mid].at <= t) {
			found = mid;
			lo = mid + 1;
		} else hi = mid - 1;
	}
	if (found < 0) return null;
	return t - samples[found].at <= LINE_GAP_MS ? samples[found] : null;
}

/** Midnight (UTC) of each day that starts inside the week. */
export function midnightsIn(span: Span): number[] {
	const out: number[] = [];
	for (let t = Math.ceil(span.from / DAY) * DAY; t <= span.to; t += DAY) out.push(t);
	return out;
}

/* ── The interactions ── */

/** An interaction read from `flows`, in the shape the live layer counts and lists. `heard` is its own time. */
export type Played = LiveHeard;

export type FlowRow = { id: number; at: number; actor: string; subject: string; kind: string };

/**
 * The rows of one hour as interactions, oldest first. Each gets a number of
 * its own from `first` on, for drawing; rows of a kind the replay doesn't
 * show are dropped (the read asks for none).
 */
export function playedOf(rows: readonly FlowRow[], first: number): Played[] {
	const out: Played[] = [];
	let id = first;
	for (const r of rows) {
		const kind = replayKindOf(r.kind);
		if (!kind || r.actor === r.subject) continue;
		out.push({
			kind,
			actor: r.actor,
			subject: r.subject,
			at: r.at,
			uri: '',
			id: id++,
			heard: r.at
		});
	}
	return out;
}

/** The interactions up to and including the moment `at`, oldest first: the part of the hours read that has been played. */
export function playedUntil(played: readonly Played[], at: number): Played[] {
	let lo = 0;
	let hi = played.length;
	while (lo < hi) {
		const mid = (lo + hi) >> 1;
		if (played[mid].at <= at) lo = mid + 1;
		else hi = mid;
	}
	return played.slice(0, lo);
}

/** A mark and how strongly it shows, from 1 (just made) to 0 (about to go). */
export type ReplayMark = Played & { strength: number };

/**
 * The marks on the map at the moment `at`: the interactions shown in the
 * trail behind it, the latest `most`, oldest first. Each holds for the
 * first half of the trail and fades over the second; `calm` holds every one
 * whole, for reduced motion.
 */
export function replayMarks(
	played: readonly Played[],
	at: number,
	trail: number,
	choice: LiveChoice,
	picked: string | null,
	calm: boolean,
	most = MOST_REPLAY_MARKS
): ReplayMark[] {
	const out: ReplayMark[] = [];
	const upTo = playedUntil(played, at);
	for (let i = upTo.length - 1; i >= 0 && out.length < most; i--) {
		const p = upTo[i];
		const age = at - p.at;
		if (age >= trail) break;
		if (!liveShows(p, choice, picked)) continue;
		const strength = calm ? 1 : Math.min(1, 2 - (2 * age) / trail);
		out.push({ ...p, strength });
	}
	return out.reverse();
}

/** How a step of the bar's keys moves the playhead: arrows by five minutes, Page Up and Down by an hour. */
export function keyStep(key: string, shift: boolean): number | 'start' | 'end' | null {
	switch (key) {
		case 'ArrowLeft':
		case 'ArrowDown':
			return shift ? -HOUR : -SAMPLE_MS;
		case 'ArrowRight':
		case 'ArrowUp':
			return shift ? HOUR : SAMPLE_MS;
		case 'PageDown':
			return -HOUR;
		case 'PageUp':
			return HOUR;
		case 'Home':
			return 'start';
		case 'End':
			return 'end';
		default:
			return null;
	}
}

/* ── Words ── */

const WEEKDAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const two = (n: number) => String(n).padStart(2, '0');

/** A clock time, UTC: `14:05`, or `14:05:12` with seconds. */
export function clockText(t: number, seconds = false): string {
	const d = new Date(t);
	const hm = `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`;
	return seconds ? `${hm}:${two(d.getUTCSeconds())}` : hm;
}

/** A day, UTC: `Sat, Dec 19`. */
export function dayText(t: number): string {
	const d = new Date(t);
	return `${WEEKDAY[d.getUTCDay()]}, ${MONTH[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

/** A moment in full: `Sat, Dec 19, 14:05 UTC`. */
export const momentText = (t: number) => `${dayText(t)}, ${clockText(t)} UTC`;

/** The label under a day on the bar: `Sat 19`. */
export function tickText(t: number): string {
	const d = new Date(t);
	return `${WEEKDAY[d.getUTCDay()]} ${d.getUTCDate()}`;
}
