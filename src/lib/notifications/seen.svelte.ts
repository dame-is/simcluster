/**
 * How far the person in this browser has read their notifications: anything
 * dated after it is new to them. It is kept in this browser for each
 * account (and for nobody in particular, signed out, where there are only
 * announcements), and for someone signed in also in their settings space,
 * as `notificationsSeen` (src/lib/settings), so that reading on one device
 * clears the count on the others. It only ever moves forward. Tabs of the
 * same browser share it, so reading in one clears the count in another.
 *
 * src/lib/settings tells it whose it is and hands it what the account
 * holds; src/lib/notifications moves it on when the list has been looked at.
 */

const KEY = 'simcluster:notifications-seen';

function readKept(key: string): number {
	try {
		const at = Number(localStorage.getItem(key));
		return Number.isFinite(at) && at > 0 ? at : 0;
	} catch {
		return 0;
	}
}

class Seen {
	/**
	 * Read up to here, in milliseconds: 0 when nothing has been read in this
	 * browser. It starts as whoever is signed out has it, since nothing tells
	 * it whose it is for a visitor who never signs in.
	 */
	at = $state(readKept(KEY));
	#key = KEY;

	constructor() {
		if (typeof window === 'undefined') return;
		window.addEventListener('storage', (event) => {
			if (event.key === this.#key) this.at = Math.max(this.at, readKept(this.#key));
		});
	}

	/** Whose it is now: an account's DID, or null for whoever is signed out. */
	use(did: string | null) {
		const key = did ? `${KEY}:${did}` : KEY;
		if (key === this.#key && this.at) return;
		this.#key = key;
		this.at = readKept(key);
	}

	/** Read up to `at`, if that is further than before. True when it moved. */
	advance(at: number): boolean {
		if (!Number.isFinite(at) || at <= this.at) return false;
		this.at = at;
		try {
			localStorage.setItem(this.#key, String(at));
		} catch {
			// Still read for this visit.
		}
		return true;
	}
}

export const seen = new Seen();
