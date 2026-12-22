/**
 * The replay layer's player: the week it covers, the activity line and the
 * outages read once when it opens, the interactions read an hour at a time
 * around the playhead, and the playhead itself, moved by dragging the bar
 * or by playing.
 *
 * While it plays, the playhead waits at an hour that is still being read,
 * and the next hour is read ahead. At most `MOST_HOURS` hours are kept; the
 * ones furthest from the playhead are let go. With reduced motion it moves
 * once a second, by a second's worth, instead of every frame.
 */

import { ReadError } from '#lib/simcluster/client.ts';
import { zeros, type LiveKind } from './live.ts';
import {
	clampTo,
	HOUR,
	playedOf,
	SPEEDS,
	startOf,
	trailOf,
	weekOf,
	WINDOW_MS,
	windowOf,
	windowsFor,
	type Outage,
	type Played,
	type Sample,
	type Span,
	type Speed
} from './replay.ts';
import { loadActivity, loadHour, loadOutages } from './stored.ts';

/** An hour of interactions: being read, read (with those to or from accounts not on the map counted apart), or failed. */
export type Hour =
	| { state: 'loading' }
	| { state: 'ready'; played: Played[]; off: Record<LiveKind, number> }
	| { state: 'error'; message: string };

/** The most hours kept at once: a busy one is about 1,300 rows. */
const MOST_HOURS = 8;
/** How long the playhead must stay put, when not playing, before the hours around it are read. */
const SETTLE_MS = 150;
/** The longest step a frame may take, so a tab that was away doesn't leap ahead. */
const MOST_FRAME_MS = 250;

export type PlayerOptions = {
	fetch?: typeof fetch;
	now?: () => number;
	frame?: (step: (t: number) => void) => number;
	cancelFrame?: (id: number) => void;
};

const say = (e: unknown, what: string) =>
	e instanceof ReadError ? e.message : `${what} didn’t load.`;

export class ReplayPlayer {
	span = $state.raw<Span>(weekOf(Date.now()));
	/** The playhead, in milliseconds. */
	at = $state(0);
	playing = $state(false);
	speed = $state.raw<Speed>(SPEEDS[0]);
	/** Whether to move in steps and hold marks whole: reduced motion. */
	calm = $state(false);
	samples = $state.raw<Sample[] | null>(null);
	outages = $state.raw<Outage[] | null>(null);
	lineError = $state<string | null>(null);

	/** Bumped whenever an hour changes state, so whatever reads the hours reads them again. */
	#version = $state(0);
	#hours = new Map<number, Hour>();
	#asking = new Map<number, AbortController>();
	#dids: ReadonlySet<string> = new Set();
	#open = false;
	#nextId = 0;
	#line: AbortController | null = null;
	#frame: number | undefined;
	#tick: ReturnType<typeof setInterval> | undefined;
	#settle: ReturnType<typeof setTimeout> | undefined;
	/** The time of the last frame while playing, or null before the first. */
	#last: number | null = null;
	#options: Required<Omit<PlayerOptions, 'fetch'>> & Pick<PlayerOptions, 'fetch'>;

	constructor(options: PlayerOptions = {}) {
		this.#options = {
			fetch: options.fetch,
			now: options.now ?? (() => Date.now()),
			frame: options.frame ?? ((step) => requestAnimationFrame(step)),
			cancelFrame: options.cancelFrame ?? ((id) => cancelAnimationFrame(id))
		};
	}

	/** What the map shows behind the playhead, in replay time. */
	get trail(): number {
		return trailOf(this.speed);
	}

	/** The hour starting at `start`, if it has been asked for. */
	hour(start: number): Hour | undefined {
		void this.#version;
		return this.#hours.get(start);
	}

	/** The hour the playhead is in. */
	get current(): Hour | undefined {
		return this.hour(windowOf(this.at));
	}

	/** The interactions read in the hours from `from` to `to`, oldest first. Hours not read yet are skipped. */
	playedBetween(from: number, to: number): Played[] {
		void this.#version;
		const out: Played[] = [];
		for (let w = windowOf(from); w <= windowOf(to); w += WINDOW_MS) {
			const h = this.#hours.get(w);
			if (h?.state === 'ready') out.push(...h.played);
		}
		return out;
	}

	/** Open on the week to now, for these accounts, at `asked` or an hour before the end. */
	open(dids: readonly string[], asked: number | null, calm: boolean) {
		this.close();
		this.#open = true;
		this.#dids = new Set(dids);
		this.calm = calm;
		this.span = weekOf(this.#options.now());
		this.at = asked === null ? startOf(this.span) : clampTo(asked, this.span);
		void this.#readLine();
		this.#fill();
	}

	close() {
		this.#open = false;
		clearTimeout(this.#settle);
		this.play(false);
		this.#line?.abort();
		this.#line = null;
		for (const a of this.#asking.values()) a.abort();
		this.#asking.clear();
		this.#hours.clear();
		this.#version++;
		this.samples = null;
		this.outages = null;
		this.lineError = null;
	}

	/** Move the playhead. While playing it reads what it needs at once; otherwise once the playhead has stayed put for `SETTLE_MS`, so a drag across the week doesn't read every hour it passes. */
	seek(t: number) {
		this.at = clampTo(t, this.span);
		clearTimeout(this.#settle);
		if (this.playing) this.#fill();
		else this.#settle = setTimeout(() => this.#fill(), SETTLE_MS);
	}

	setSpeed(id: string) {
		this.speed = SPEEDS.find((s) => s.id === id) ?? SPEEDS[0];
		this.#fill();
	}

	play(on: boolean) {
		if (on && !this.#open) return;
		if (on === this.playing) return;
		this.playing = on;
		if (this.#frame !== undefined) this.#options.cancelFrame(this.#frame);
		this.#frame = undefined;
		clearInterval(this.#tick);
		this.#tick = undefined;
		if (!on) return;
		// From the end, play the last hour again.
		if (this.at >= this.span.to) this.at = clampTo(this.span.to - HOUR, this.span);
		this.#dropFailed();
		this.#fill();
		if (this.calm) {
			this.#tick = setInterval(() => this.#advance(1000), 1000);
		} else {
			this.#last = null;
			const step = (t: number) => {
				const dt = this.#last === null ? 0 : Math.min(MOST_FRAME_MS, t - this.#last);
				this.#last = t;
				this.#advance(dt);
				if (this.playing) this.#frame = this.#options.frame(step);
			};
			this.#frame = this.#options.frame(step);
		}
	}

	/** Read again whatever failed. */
	retry() {
		this.#dropFailed();
		if (this.lineError) void this.#readLine();
		this.#fill();
	}

	/** Forget the hours that failed, so the next `#fill` asks for them again. */
	#dropFailed() {
		for (const [w, h] of this.#hours) if (h.state === 'error') this.#hours.delete(w);
		this.#version++;
	}

	#advance(realMs: number) {
		// Wait for the hour the playhead is in.
		if (this.current?.state !== 'ready') {
			if (this.current?.state === 'error') this.play(false);
			return;
		}
		const next = this.at + (realMs * this.speed.perSecond) / 1000;
		if (next >= this.span.to) {
			this.at = this.span.to;
			this.play(false);
			return;
		}
		const crossed = windowOf(next) !== windowOf(this.at);
		this.at = next;
		if (crossed) this.#fill();
	}

	/** Ask for the hours the playhead needs, and let go of the furthest past `MOST_HOURS`. */
	#fill() {
		if (!this.#open) return;
		const needed = windowsFor(this.at, this.trail, this.playing, this.span);
		for (const w of needed) if (!this.#hours.has(w)) void this.#readHour(w);
		if (this.#hours.size <= MOST_HOURS) return;
		const keep = new Set(needed);
		const here = windowOf(this.at);
		const far = [...this.#hours.keys()]
			.filter((w) => !keep.has(w))
			.sort((a, b) => Math.abs(b - here) - Math.abs(a - here));
		for (const w of far.slice(0, this.#hours.size - MOST_HOURS)) {
			this.#asking.get(w)?.abort();
			this.#asking.delete(w);
			this.#hours.delete(w);
		}
		this.#version++;
	}

	async #readHour(start: number) {
		const asking = new AbortController();
		this.#asking.set(start, asking);
		this.#hours.set(start, { state: 'loading' });
		this.#version++;
		let next: Hour;
		try {
			const rows = await loadHour(start, { fetch: this.#options.fetch, signal: asking.signal });
			const all = playedOf(rows, this.#nextId);
			this.#nextId += all.length;
			const played: Played[] = [];
			const off = zeros();
			for (const p of all) {
				if (this.#dids.has(p.actor) && this.#dids.has(p.subject)) played.push(p);
				else off[p.kind]++;
			}
			next = { state: 'ready', played, off };
		} catch (e) {
			if (asking.signal.aborted) return;
			next = { state: 'error', message: say(e, 'This hour’s interactions') };
		}
		if (this.#asking.get(start) !== asking) return;
		this.#asking.delete(start);
		this.#hours.set(start, next);
		this.#version++;
	}

	async #readLine() {
		this.#line?.abort();
		const asking = new AbortController();
		this.#line = asking;
		this.lineError = null;
		const options = { fetch: this.#options.fetch, signal: asking.signal };
		try {
			const [samples, outages] = await Promise.all([
				loadActivity(this.span.from, options),
				loadOutages(this.span.from, options)
			]);
			if (this.#line !== asking) return;
			this.samples = samples;
			this.outages = outages;
		} catch (e) {
			if (asking.signal.aborted || this.#line !== asking) return;
			this.lineError = say(e, 'The activity line');
		}
	}
}
