/**
 * This tab's part in the meditation room: the sit it is in, the bell that
 * goes with it, keeping the screen on while it lasts, and the choices for
 * all that, kept in this browser.
 *
 * The sit itself is `presence.sit` (src/lib/data/presence.svelte.ts), which
 * the rooms write into this member's presence record, so the others see
 * them in it. Leaving the room is leaving the sit: presence drops it, and
 * the room's page calls `away` as it goes.
 *
 * The bell rings in this browser only; everyone in a sit hears their own,
 * at the same moment by their own clock. It rings once when a sit begins
 * and twice when it is over. Someone who joins a sit already under way
 * hears it once, softly, to begin by.
 *
 * While a sit lasts the tab asks to keep the screen on (the Screen Wake
 * Lock API, where the browser has it), so a phone left on the floor does
 * not lock itself and miss the bell. A phone locked anyway goes quiet; its
 * member still counts as sitting until the sit is over (presenceOf in
 * src/lib/atproto/records.ts), but it may not ring.
 */

import { nameOf, presence } from '#lib/data/presence.svelte.ts';
import { awake, ring, wake } from './bell.ts';
import { LENGTH, LENGTHS, phaseOf, sameSit, sitEnd, startFor, type Sit } from './sits.ts';

const KEY = 'simcluster:meditation';

/**
 * How often the bells to come are set again on the sound card's clock, in
 * case it stopped while the computer slept; and how near a bell has to be
 * for that to be left alone, so that setting it again cannot ring it twice.
 */
const RESET_MS = 15_000;
const NEAR_MS = 3_000;

type Kept = { length: number; bell: boolean; time: boolean };

const isLength = (value: unknown): value is number =>
	(LENGTHS as readonly unknown[]).includes(value);

class Sitting {
	/** How long a sit is begun at. */
	length = $state<number>(LENGTH);
	/** Whether the bell rings. */
	bell = $state(true);
	/** Whether the time left is shown while sitting. Some would rather not see it. */
	time = $state(true);
	/** True when the bell is on but the browser has not let it ring: it waits for a press. */
	muted = $state(false);
	/**
	 * The last sit this tab sat through to the end: how many minutes of it
	 * this tab sat (all of them, unless it joined late), and who else sat
	 * it. Until another is begun.
	 */
	done = $state.raw<{ sit: Sit; sat: number; with: string[] } | null>(null);

	#cancel: (() => void)[] = [];
	#end: ReturnType<typeof setTimeout> | undefined;
	#reset: ReturnType<typeof setInterval> | undefined;
	#lock: WakeLockSentinel | null = null;
	#awake = false;
	/** When this tab joined the sit it is in. */
	#joined = 0;

	constructor() {
		if (typeof window === 'undefined') return;
		try {
			this.#load(localStorage.getItem(KEY));
		} catch {
			// Nowhere to keep them: the choices start as they are each visit.
		}
		window.addEventListener('storage', (event) => {
			if (event.key === KEY) this.#load(event.newValue);
		});
		document.addEventListener('visibilitychange', () => {
			if (document.visibilityState !== 'visible') return;
			// A screen lock is let go when the tab is hidden; and the sound card's clock may have stopped.
			if (this.#awake) void this.#keepAwake(true);
			if (presence.sit) this.#bells(presence.sit);
		});
	}

	/** The sit this tab is in, or null. */
	get sit(): Sit | null {
		return presence.sit;
	}

	/** Begin a sit, on the first whole minute far enough off for others to come in. */
	begin(minutes: number = this.length) {
		this.#keep({ length: minutes });
		this.#enter({ start: startFor(Date.now()), minutes });
	}

	/** Join a sit that is not over: one that has not begun, or one under way. */
	join(sit: Sit) {
		if (phaseOf(sit, Date.now()) === 'over') return;
		this.#enter(sit);
	}

	/** Leave the sit, before it is over. */
	leave() {
		presence.sit = null;
		this.#stop();
	}

	/** Leave the room: the sit, and what was said about the last one. */
	away() {
		this.leave();
		this.done = null;
	}

	/** Turn the bell on or off. On, it is a press, so the browser lets it ring. */
	async setBell(on: boolean) {
		this.#keep({ bell: on });
		if (!on) {
			this.#silence();
			this.muted = false;
			return;
		}
		this.muted = !(await wake());
		if (presence.sit) this.#bells(presence.sit);
	}

	setTime(on: boolean) {
		this.#keep({ time: on });
	}

	/** Ring the bell once now, to hear it. Also wakes it, if the browser had it waiting. */
	async hear() {
		this.muted = !(await wake());
		ring(Date.now());
		if (presence.sit) this.#bells(presence.sit);
	}

	#enter(sit: Sit) {
		// Woken first, in the press itself: some browsers allow sound only there.
		const waking = this.bell ? wake() : Promise.resolve(false);
		this.#stop();
		this.done = null;
		presence.sit = sit;
		this.#joined = Date.now();
		this.#end = setTimeout(() => this.#finish(sit), Math.max(0, sitEnd(sit) - Date.now()));
		this.#reset = setInterval(() => this.#bells(sit), RESET_MS);
		void this.#keepAwake(true);
		const late = phaseOf(sit, Date.now()) === 'sitting';
		void waking.then((ok) => {
			if (!sameSit(presence.sit, sit) || !this.bell) return;
			this.muted = !ok;
			if (late) ring(Date.now(), { loud: 0.6 });
			this.#bells(sit);
		});
	}

	/** The sit is over: say who sat it, and let the bell ring out. */
	#finish(sit: Sit) {
		if (!sameSit(presence.sit, sit)) return;
		const others = presence.people
			.filter((person) => !person.you && sameSit(person.sit, sit))
			.map(nameOf);
		const sat = Math.max(1, Math.round((sitEnd(sit) - Math.max(sit.start, this.#joined)) / 60_000));
		this.done = { sit, sat: Math.min(sat, sit.minutes), with: others };
		presence.sit = null;
		clearInterval(this.#reset);
		void this.#keepAwake(false);
	}

	/**
	 * Set the bells still to come for a sit, on the sound card's clock: once
	 * as it begins, twice as it ends. Left alone while one is about to ring.
	 */
	#bells(sit: Sit) {
		if (!this.bell || !awake() || !sameSit(presence.sit, sit)) return;
		const now = Date.now();
		const end = sitEnd(sit);
		if ((sit.start > now && sit.start - now < NEAR_MS) || end - now < NEAR_MS) return;
		this.#silence();
		if (sit.start > now) this.#cancel.push(ring(sit.start));
		this.#cancel.push(ring(end, { times: 2, gap: 6 }));
	}

	#silence() {
		for (const cancel of this.#cancel) cancel();
		this.#cancel = [];
	}

	#stop() {
		clearTimeout(this.#end);
		clearInterval(this.#reset);
		this.#silence();
		void this.#keepAwake(false);
	}

	/** Ask the browser to keep the screen on, or let it go. Nothing, where the browser cannot. */
	async #keepAwake(on: boolean) {
		this.#awake = on;
		if (!on) {
			const lock = this.#lock;
			this.#lock = null;
			await lock?.release().catch(() => undefined);
			return;
		}
		if (this.#lock || document.visibilityState !== 'visible' || !('wakeLock' in navigator)) return;
		try {
			const lock = await navigator.wakeLock.request('screen');
			if (!this.#awake) return void lock.release();
			this.#lock = lock;
			lock.addEventListener('release', () => {
				if (this.#lock === lock) this.#lock = null;
			});
		} catch {
			// Refused (low battery, say): the screen may lock, and the sit goes on.
		}
	}

	#load(raw: string | null) {
		try {
			const kept = raw ? (JSON.parse(raw) as Partial<Kept>) : {};
			if (isLength(kept.length)) this.length = kept.length;
			if (typeof kept.bell === 'boolean') this.bell = kept.bell;
			if (typeof kept.time === 'boolean') this.time = kept.time;
		} catch {
			// Nothing kept, or not readable: the choices start as they are.
		}
	}

	#keep(change: Partial<Kept>) {
		if (change.length !== undefined && isLength(change.length)) this.length = change.length;
		if (change.bell !== undefined) this.bell = change.bell;
		if (change.time !== undefined) this.time = change.time;
		try {
			localStorage.setItem(
				KEY,
				JSON.stringify({ length: this.length, bell: this.bell, time: this.time })
			);
		} catch {
			// They still hold for this visit.
		}
	}
}

export const sitting = new Sitting();
