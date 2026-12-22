/**
 * How many of the cluster's accounts are active now, for the menus of who
 * is around (src/lib/floor/ActiveNow.svelte) and the buttons they open from
 * (src/lib/floor/ActiveLine.svelte): the pulse the Map's live layer shows
 * (`rpc/pulse`, ./client.ts), read here once for everything on the page
 * that shows it.
 *
 * It is asked for only while something watches it: a menu that is open or
 * a button that is drawn, in a tab that is being looked at. The first to
 * watch asks at once, unless the last answer is less than a minute old, and
 * then it is asked again every minute, as the Map asks. When the last one
 * stops watching, or the tab is put away, nothing more is asked, and the
 * last answer is kept to show the next time something watches, while it is
 * asked again.
 *
 * The Map's live layer asks on its own (src/lib/map/live.svelte.ts) and
 * hands each answer here, so a page with both open asks once a minute, not
 * twice.
 *
 * With it, the past day of the same count, for the line drawn beside it
 * (./spark.ts): the consumer's `activity` samples from the last 24 hours,
 * one every five minutes, so 288 at most, in one request. That is read when
 * the first menu opens and then at most every five minutes while one is
 * open, since nothing new comes sooner: on the minute the pulse is asked,
 * the day is asked too if its last reading is five minutes old.
 *
 * The buttons draw the same day a quarter as wide, where a pixel is half an
 * hour or so, and they are on the screen for as long as the page is. So a
 * watch can ask for the day `seldom`: every half hour, while no menu is
 * open to want it sooner. The count at the line's end still moves with the
 * minute.
 *
 * Home watches the count too, for as long as it is open, to draw the
 * cluster as circles walking between its rooms (src/lib/floor/Roamers.svelte).
 * It has no use for the day, so a page with Home open and every menu shut
 * asks for the count alone.
 *
 * A read that fails keeps the last answer, as the Map does, and says what
 * went wrong. A day that fails is tried again five minutes on.
 */

import {
	PULSE_EVERY_MS,
	PULSE_MINUTES,
	ReadError,
	readPulse,
	readRows,
	type Pulse
} from './client.ts';
import { DAY_MS, MINUTE, SAMPLE_MS, type Point } from './spark.ts';

/** Longer than this and a read is given up, so a request that never answers can't stop the asking. */
const TIMEOUT_MS = 20_000;
/** A day has 288 samples; more than this means the filter went wrong. */
const MOST_DAY_SAMPLES = 600;
/** How often the day is read for a watch that draws it small. */
export const SELDOM_MS = 30 * MINUTE;

/** The samples from `since` on, oldest first. */
export function readDay(since: number, options: { fetch?: typeof fetch } = {}): Promise<Point[]> {
	return readRows(
		'activity',
		{
			select: ['at', 'active'],
			where: [['at', `gte.${new Date(since).toISOString()}`]],
			order: ['at']
		},
		{ ...options, most: MOST_DAY_SAMPLES, signal: AbortSignal.timeout(TIMEOUT_MS) }
	);
}

type Options = {
	/** Read the pulse. */
	read?: () => Promise<Pulse>;
	/** How often to read the pulse. */
	every?: number;
	/** Read the samples from a moment on. */
	readDay?: (since: number) => Promise<Point[]>;
	/** How often to read the day. */
	dayEvery?: number;
	/** How often to read the day while only watches that want it seldom are left. */
	daySeldom?: number;
};

/** Whether a watch wants the past day: as often as there is something new, seldom, or not at all. */
export type WantsDay = boolean | 'seldom';

export class PulseWatch {
	/** The last answer, kept through a failed read and between watches. */
	value = $state.raw<Pulse | null>(null);
	/** What went wrong with the last read, or null if it worked. */
	error = $state<string | null>(null);
	/** When the last answer came, by this browser's clock: 0 for never. */
	readAt = $state(0);
	/** The past day's samples, oldest first, kept as `value` is. */
	day = $state.raw<Point[] | null>(null);
	/** What went wrong reading the day, or null if it worked. */
	dayError = $state<string | null>(null);

	#watchers = 0;
	#dayWatchers = 0;
	#seldomWatchers = 0;
	#visible = true;
	#asking = false;
	#next: ReturnType<typeof setTimeout> | undefined;
	#dayAt = 0;
	#dayAsking = false;
	readonly #read: () => Promise<Pulse>;
	readonly #every: number;
	readonly #readDay: (since: number) => Promise<Point[]>;
	readonly #dayEvery: number;
	readonly #daySeldom: number;

	/** The options are for tests: the pulse and the samples themselves, a minute, five and thirty, unless given. */
	constructor({
		read = () => readPulse(PULSE_MINUTES, { signal: AbortSignal.timeout(TIMEOUT_MS) }),
		every = PULSE_EVERY_MS,
		readDay: day = (since) => readDay(since),
		dayEvery = SAMPLE_MS,
		daySeldom = SELDOM_MS
	}: Options = {}) {
		this.#read = read;
		this.#every = every;
		this.#readDay = day;
		this.#dayEvery = dayEvery;
		this.#daySeldom = daySeldom;
	}

	/**
	 * Start watching. What it returns stops this watch; the asking stops with
	 * the last. A watch that has no use for the past day (`day` false, as
	 * Home's circles have none) asks for the count alone, and the day is read
	 * only while some watch wants it: every five minutes while one wants it
	 * as it comes, and every half hour while those left want it `seldom`.
	 */
	watch({ day = true }: { day?: WantsDay } = {}): () => void {
		const count = (by: 1 | -1) => {
			this.#watchers += by;
			if (day === 'seldom') this.#seldomWatchers += by;
			else if (day) this.#dayWatchers += by;
		};
		count(1);
		if (this.#watchers === 1) this.#go();
		else if (day) this.#dayIfDue();
		let done = false;
		return () => {
			if (done) return;
			done = true;
			count(-1);
			if (!this.#watchers) clearTimeout(this.#next);
		};
	}

	/** The tab came into sight or went out of it. */
	seen(visible: boolean) {
		if (visible === this.#visible) return;
		this.#visible = visible;
		if (visible) this.#go();
		else clearTimeout(this.#next);
	}

	/** An answer read elsewhere (the Map's live layer): kept, and counted as this minute's. */
	offer(pulse: Pulse) {
		this.#keep(pulse);
		this.#dayIfDue();
		if (this.#running && !this.#asking) this.#wait(this.#every);
	}

	get #running() {
		return this.#watchers > 0 && this.#visible;
	}

	#go() {
		this.#dayIfDue();
		if (!this.#running || this.#asking) return;
		const age = Date.now() - this.readAt;
		if (this.readAt && age < this.#every) this.#wait(this.#every - age);
		else void this.#ask();
	}

	#wait(ms: number) {
		clearTimeout(this.#next);
		this.#next = setTimeout(() => void this.#ask(), ms);
	}

	#keep(pulse: Pulse) {
		this.value = pulse;
		this.error = null;
		this.readAt = Date.now();
	}

	/**
	 * One read. One already under way is let finish even if nobody is
	 * watching any more, so its answer is there for the next menu opened.
	 */
	async #ask() {
		clearTimeout(this.#next);
		this.#dayIfDue();
		this.#asking = true;
		try {
			this.#keep(await this.#read());
		} catch (e) {
			this.error = e instanceof ReadError ? e.message : 'The count of who is active didn’t load.';
		}
		this.#asking = false;
		if (this.#running) this.#wait(this.#every);
	}

	/**
	 * Read the day, if something watching wants it and the last reading, or
	 * try, is old enough for the keenest of them: five minutes, or half an
	 * hour when all that are left want it seldom.
	 */
	#dayIfDue() {
		const every = this.#dayWatchers ? this.#dayEvery : this.#seldomWatchers ? this.#daySeldom : 0;
		if (!this.#running || !every || this.#dayAsking) return;
		if (this.#dayAt && Date.now() - this.#dayAt < every) return;
		void this.#askDay();
	}

	async #askDay() {
		this.#dayAsking = true;
		try {
			this.day = await this.#readDay(Date.now() - DAY_MS);
			this.dayError = null;
		} catch (e) {
			this.dayError =
				e instanceof ReadError ? e.message : 'The count over the past day didn’t load.';
		}
		this.#dayAt = Date.now();
		this.#dayAsking = false;
	}
}

/** The one every menu and button reads, and Home's circles (src/lib/floor/Roamers.svelte). */
export const clusterPulse = new PulseWatch();

if (typeof document !== 'undefined') {
	const look = () => clusterPulse.seen(document.visibilityState === 'visible');
	look();
	document.addEventListener('visibilitychange', look);
}
