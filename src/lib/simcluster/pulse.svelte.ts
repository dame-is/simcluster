/**
 * How many of the cluster's accounts are active now, for the menus of who
 * is around (src/lib/floor/ActiveNow.svelte): the pulse the Map's live layer
 * shows (`rpc/pulse`, ./client.ts), read here once for every menu on the
 * page.
 *
 * It is asked for only while something watches it: a menu that is open, in
 * a tab that is being looked at. The first to watch asks at once, unless
 * the last answer is less than a minute old, and then it is asked again
 * every minute, as the Map asks. When the last one stops watching, or the
 * tab is put away, nothing more is asked, and the last answer is kept to
 * show the next time a menu opens, while it is asked again.
 *
 * The Map's live layer asks on its own (src/lib/map/live.svelte.ts) and
 * hands each answer here, so a page with both open asks once a minute, not
 * twice.
 *
 * A read that fails keeps the last answer, as the Map does, and says what
 * went wrong.
 */

import { PULSE_EVERY_MS, PULSE_MINUTES, ReadError, readPulse, type Pulse } from './client.ts';

/** Longer than this and a read is given up, so a request that never answers can't stop the asking. */
const TIMEOUT_MS = 20_000;

export class PulseWatch {
	/** The last answer, kept through a failed read and between watches. */
	value = $state.raw<Pulse | null>(null);
	/** What went wrong with the last read, or null if it worked. */
	error = $state<string | null>(null);
	/** When the last answer came, by this browser's clock: 0 for never. */
	readAt = $state(0);

	#watchers = 0;
	#visible = true;
	#asking = false;
	#next: ReturnType<typeof setTimeout> | undefined;
	readonly #read: () => Promise<Pulse>;
	readonly #every: number;

	/** `read` and `every` are for tests: the pulse itself, and a minute, unless given. */
	constructor(
		read: () => Promise<Pulse> = () =>
			readPulse(PULSE_MINUTES, { signal: AbortSignal.timeout(TIMEOUT_MS) }),
		every = PULSE_EVERY_MS
	) {
		this.#read = read;
		this.#every = every;
	}

	/** Start watching. What it returns stops this watch; the asking stops with the last. */
	watch(): () => void {
		this.#watchers++;
		if (this.#watchers === 1) this.#go();
		let done = false;
		return () => {
			if (done) return;
			done = true;
			this.#watchers--;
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
		if (this.#running && !this.#asking) this.#wait(this.#every);
	}

	get #running() {
		return this.#watchers > 0 && this.#visible;
	}

	#go() {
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
		this.#asking = true;
		try {
			this.#keep(await this.#read());
		} catch (e) {
			this.error = e instanceof ReadError ? e.message : 'The count of who is active didn’t load.';
		}
		this.#asking = false;
		if (this.#running) this.#wait(this.#every);
	}
}

/** The one every menu reads. */
export const clusterPulse = new PulseWatch();

if (typeof document !== 'undefined') {
	const look = () => clusterPulse.seen(document.visibilityState === 'visible');
	look();
	document.addEventListener('visibilitychange', look);
}
