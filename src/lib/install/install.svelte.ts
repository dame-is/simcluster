import { openedAsApp, seeing, type Seen } from './device.ts';
import { add, decline, due, finish, FRESH, look, readKept, type Kept } from './timing.ts';

/**
 * Putting the site on the home screen of a phone or tablet: whether to
 * suggest it (src/lib/install/timing.ts says when), how
 * (src/lib/install/HowTo.svelte), and, where the browser offers, doing it
 * with one press. The suggestion is src/lib/install/InstallHint.svelte;
 * Notifications, under Settings (src/routes/settings/notifications), has the
 * same steps for whenever they are wanted, and the tour offers it to a member
 * and ticks it off (src/lib/tour).
 *
 * It counts visits and how long the site is in view, and keeps that, and
 * what was said to the suggestion, in this browser. None of it goes
 * anywhere else.
 *
 * Chrome, Edge and Samsung Internet on Android can offer to install the
 * site themselves (`beforeinstallprompt`), which Chrome does only for a
 * site with a service worker that answers its requests, as this one's
 * does (src/service-worker). Their own banner for that is held back, and
 * the offer kept, so it is made when the suggestion is, and not on
 * someone's first look round. Safari, and Firefox, make no such offer,
 * and there the steps are all there is.
 *
 * The manifest and the icons that make the site installable at all are
 * src/lib/pwa.
 */

const KEY = 'simcluster:home-screen';

/** How often the time in view is counted, while the site is in view. */
const TICK = 5_000;

/** How often, at most, it is written down that the site is still in view. */
const NOTE = 30_000;

/** The browser's offer to install the site. */
type Offer = Event & {
	prompt(): Promise<unknown>;
	userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

function read(): Kept {
	try {
		return readKept(JSON.parse(localStorage.getItem(KEY) ?? 'null'));
	} catch {
		return FRESH;
	}
}

function write(kept: Kept) {
	try {
		localStorage.setItem(KEY, JSON.stringify(kept));
	} catch {
		// Not kept: it may be suggested again sooner than it should be, which is no great harm.
	}
}

class HomeScreen {
	/** The phone or tablet the site is open on, and in which browser. */
	readonly seen: Seen =
		typeof navigator === 'undefined'
			? { device: null, browser: 'other', inApp: false }
			: seeing(navigator.userAgent, navigator.maxTouchPoints ?? 0);

	/** Whether the site has been opened from the home screen: there is nothing to suggest. */
	opened = $state(false);

	/** What this browser remembers of visits and of the suggestion. */
	kept = $state.raw<Kept>(FRESH);

	/** How long the site has been in view in this visit, in milliseconds, counted every few seconds. */
	inView = $state(0);

	/** When it was last counted. */
	#now = $state(0);

	#offer = $state.raw<Offer | null>(null);

	/** Whether the browser has offered to install the site, which it then does with one press (`install`). */
	readonly offered = $derived(this.#offer !== null);

	/** Whether the site could be put on this device's home screen from here. */
	readonly possible = $derived(this.seen.device !== null && !this.seen.inApp && !this.opened);

	/**
	 * Whether the site is on this device's home screen, as far as can be told
	 * from here. On an iPhone or iPad only the copy opened from there knows.
	 * On Android the browser says so when it is put there. A browser that
	 * offers to install it again no longer has it.
	 */
	readonly installed = $derived(this.opened || (this.kept.added && !this.offered));

	/** Whether to suggest it now. */
	readonly due = $derived(this.possible && due(this.kept, this.#now, this.inView));

	#started = false;

	constructor() {
		if (typeof window === 'undefined') return;
		// Listened for from the first, as the offer can come before the page has been drawn.
		window.addEventListener('beforeinstallprompt', (event) => {
			event.preventDefault();
			this.#offer = event as Offer;
		});
		window.addEventListener('appinstalled', () => {
			this.#offer = null;
			this.#keep(add(this.kept));
		});
	}

	/** Start counting. Called once there is a page. */
	start() {
		if (this.#started || typeof window === 'undefined') return;
		this.#started = true;
		this.opened = openedAsApp();
		this.kept = read();
		// On Android the browser and the copy on the home screen share what is kept, so this tells the browser.
		if (this.opened && !this.kept.added) this.#keep(add(this.kept));
		if (!this.possible || this.kept.done) return;

		let since: number | null = null;
		let noted = 0;

		const count = () => {
			if (since === null) return;
			const now = Date.now();
			this.inView += now - since;
			this.#now = since = now;
			if (now - noted >= NOTE) {
				noted = now;
				this.#keep({ ...this.kept, seen: now });
			}
		};

		const shown = () => {
			const now = Date.now();
			// What another tab has written is in `kept` already (the `storage` listener below).
			const { kept, arrived } = look(this.kept, now);
			if (arrived) this.inView = 0;
			this.#now = since = noted = now;
			this.#keep(kept);
		};

		const hidden = () => {
			count();
			since = null;
			this.#keep({ ...this.kept, seen: Date.now() });
		};

		if (document.visibilityState === 'visible') shown();
		document.addEventListener('visibilitychange', () => {
			if (document.visibilityState === 'visible') shown();
			else hidden();
		});
		window.addEventListener('pagehide', hidden);
		setInterval(count, TICK);

		// Put away, or done with, in another tab: so it is in this one.
		window.addEventListener('storage', (event) => {
			if (event.key === KEY) this.kept = read();
		});
	}

	/** Ask the browser to install the site, where it has offered to. */
	async install() {
		const offer = this.#offer;
		if (!offer) return;
		// An offer is made once: a new one comes, if it comes, after this.
		this.#offer = null;
		try {
			await offer.prompt();
			const { outcome } = await offer.userChoice;
			if (outcome === 'accepted') this.#keep(add(this.kept));
		} catch {
			// The browser would not make it after all: the steps are still there.
		}
	}

	/** "Not now": it rests for a while, and the second time, for good. */
	decline() {
		this.#keep(decline(this.kept, Date.now()));
	}

	/** The steps have been read: it is not suggested again. */
	finish() {
		this.#keep(finish(this.kept));
	}

	#keep(kept: Kept) {
		this.kept = kept;
		write(kept);
	}
}

export const homeScreen = new HomeScreen();
