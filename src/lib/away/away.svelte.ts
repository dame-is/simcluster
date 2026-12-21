/**
 * When the person in this browser was last on the site, and whether they
 * have just come back after a while away. ./away.ts says what happened in
 * between, ./AwayNote.svelte offers to show it, and ./AwaySummary.svelte
 * shows it.
 *
 * While a tab of the site is being looked at, it notes the time here every
 * minute, and once more as it is put away (`last here`, kept in this
 * browser for each account and shared by its tabs). A tab opened, or looked
 * at again, LEAST_AWAY or more after that is someone coming back, and so is
 * a tab whose minute comes round that late, as when a laptop wakes.
 *
 * What the account says about when the person last looked in a room, on
 * any device, moves the start of that time away up, or shows there was
 * none: someone who read the chat on their phone an hour ago is not told
 * on their laptop that they have been gone three days. src/lib/settings
 * hands that over each time it reads the account. Nothing more is written
 * to the account for this: looking in a room writes there already
 * (src/lib/news). Someone who was only on Home on another device has not
 * looked in a room, so that visit does not count.
 *
 * The return is kept in this browser too, for each account, so that a
 * reload or a second tab finds it, the card is not offered twice, and the
 * summary can be opened again for a while after (KEEP_MS).
 *
 * Someone never noted here who has looked in the rooms in this browser
 * before counts from their last look, so the first visit after this was
 * added can be a return too.
 *
 * How it is offered (`way`: a card, a notification or not at all) and
 * after how long away (`after`) are choices, kept in this browser and,
 * signed in, in the account with the other settings (`awaySummary` and
 * `awayAfter`, src/lib/settings). Off or not, the time here is still
 * noted, in this browser only, so that turning it on again works at once.
 *
 * Like src/lib/news/looked.svelte.ts it knows nothing of the account or the
 * settings, so the settings can hand it what they read without the two
 * importing each other.
 */

import {
	cameBack,
	current,
	DEFAULT_AFTER,
	DEFAULT_WAY,
	heard,
	isAwayAfter,
	isAwayWay,
	readReturn,
	type AwayAfter,
	type AwayWay,
	type Return
} from './away.ts';

const HERE = 'simcluster:last-here:';
const BACK = 'simcluster:came-back:';
const WAY = 'simcluster:away-summary';
const AFTER = 'simcluster:away-after';

/** How often a tab that is being looked at notes that the person is here. */
const BEAT_MS = 60_000;

function readNumber(key: string): number {
	try {
		const at = Number(localStorage.getItem(key));
		return Number.isFinite(at) && at > 0 ? at : 0;
	} catch {
		return 0;
	}
}

function write(key: string, value: string | null) {
	try {
		if (value === null) localStorage.removeItem(key);
		else localStorage.setItem(key, value);
	} catch {
		// Still known for this visit.
	}
}

function readChoice<T>(key: string, is: (v: unknown) => v is T): T | null {
	try {
		const kept = localStorage.getItem(key);
		return is(kept) ? kept : null;
	} catch {
		return null;
	}
}

class Away {
	/** The last time the person came back after a while away: null for none, or nobody signed in. */
	back = $state.raw<Return | null>(null);
	/** How it is offered, as chosen in this browser or the account: null for not chosen. */
	pickedWay = $state<AwayWay | null>(null);
	/** After how long away, as chosen: null for not chosen. */
	pickedAfter = $state<AwayAfter | null>(null);
	/** Whether the summary is open. */
	open = $state(false);
	/**
	 * When the account last said when the person looked in a room: a return
	 * is not offered until the account has had its say on it, unless the
	 * choices are not kept there.
	 */
	heardAt = $state(0);

	/** Whose it is: an account's DID, or null for nobody. */
	#did: string | null = null;
	/** Their last look in a room in this browser, for when they have never been noted here. */
	#fallback = 0;
	#timer: ReturnType<typeof setInterval> | undefined;
	/** Asks for the account to be read again: the settings say how, when they start (src/lib/settings). */
	#ask: (() => void) | null = null;

	constructor() {
		if (typeof window === 'undefined') return;
		this.pickedWay = readChoice(WAY, isAwayWay);
		this.pickedAfter = readChoice(AFTER, isAwayAfter);
		document.addEventListener('visibilitychange', () => {
			if (document.visibilityState === 'visible') this.#start();
			else this.#stop();
		});
		// Another tab came back, answered the card, or chose how or when it is offered.
		window.addEventListener('storage', (event) => {
			if (this.#did && event.key === BACK + this.#did) this.back = readReturn(event.newValue);
			if (event.key === WAY) this.pickedWay = isAwayWay(event.newValue) ? event.newValue : null;
			if (event.key === AFTER)
				this.pickedAfter = isAwayAfter(event.newValue) ? event.newValue : null;
		});
	}

	/** How it is offered: a card, a notification, or not at all. */
	get way(): AwayWay {
		return this.pickedWay ?? DEFAULT_WAY;
	}

	/** After how long away it is offered. */
	get after(): AwayAfter {
		return this.pickedAfter ?? DEFAULT_AFTER;
	}

	/** The return whose summary can still be opened, at `now`. */
	at(now: number): Return | null {
		return current(this.back, now);
	}

	/**
	 * Whose it is now: an account's DID, or null for nobody. `lastLook` is
	 * their last look in a room in this browser, counted from if they have
	 * never been noted here.
	 */
	use(did: string | null, lastLook = 0) {
		if (did === this.#did) return;
		this.#stop();
		this.#did = did;
		this.#fallback = lastLook;
		this.open = false;
		this.back = did ? readReturn(this.#read(BACK)) : null;
		if (did && document.visibilityState !== 'hidden') this.#start();
	}

	/**
	 * What the account says: the person looked in a room at `seen`, on some
	 * device. If that was while they were away from here, they were away for
	 * less time than this browser thought, or not at all.
	 */
	heard(seen: number) {
		this.heardAt = Date.now();
		const back = this.back;
		if (!back || !(seen > 0)) return;
		const next = heard(back, seen);
		if (next === back) return;
		this.back = next;
		this.#keep();
	}

	/** How to have the account read again, so that a return is checked against it at once. */
	askWith(ask: () => void) {
		this.#ask = ask;
	}

	/** The card has been answered: opened, or put away. */
	answer() {
		if (!this.back || this.back.answered) return;
		this.back = { ...this.back, answered: true };
		this.#keep();
	}

	/** Open the summary, from the card or the overview. */
	show() {
		this.answer();
		this.open = true;
	}

	/** Choose how it is offered, in this browser (src/lib/settings sends it to the account). */
	chooseWay(way: AwayWay) {
		this.pickedWay = way;
		write(WAY, way);
	}

	/** Choose after how long away it is offered, in this browser. */
	chooseAfter(after: AwayAfter) {
		this.pickedAfter = after;
		write(AFTER, after);
	}

	/** Note that the person is here, and whether they have just come back. */
	#beat = () => {
		if (!this.#did) return;
		const now = Date.now();
		const back = cameBack(readNumber(HERE + this.#did) || this.#fallback, now);
		this.#fallback = 0;
		write(HERE + this.#did, String(now));
		if (back) {
			this.back = back;
			this.open = false;
			this.#keep();
			this.#ask?.();
		}
	};

	#start() {
		if (!this.#did || this.#timer !== undefined) return;
		this.#beat();
		this.#timer = setInterval(this.#beat, BEAT_MS);
	}

	#stop() {
		if (this.#timer === undefined) return;
		clearInterval(this.#timer);
		this.#timer = undefined;
		// Put away now: this is the last moment they were here, until a tab is looked at again.
		this.#beat();
	}

	#read(prefix: string): string | null {
		if (!this.#did) return null;
		try {
			return localStorage.getItem(prefix + this.#did);
		} catch {
			return null;
		}
	}

	#keep() {
		if (this.#did) write(BACK + this.#did, this.back ? JSON.stringify(this.back) : null);
	}
}

export const away = new Away();
