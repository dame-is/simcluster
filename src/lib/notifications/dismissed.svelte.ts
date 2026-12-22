/**
 * Which announcements the person in this browser has dismissed
 * (./dismissed.ts). It is kept in this browser for each account, shared by
 * its tabs, and in the person's account with their other settings
 * (`announcementsDismissed`, src/lib/settings), so one dismissed on a phone
 * is gone on a laptop too. Someone signed out dismisses nothing:
 * announcements are all their notifications hold.
 *
 * Like src/lib/tour/tour.svelte.ts it knows nothing of the account or the
 * settings, so the settings can hand it what the account holds, and it can
 * hand them what to send, without the two importing each other.
 */

import { dismissedAhead, joinDismissed, readDismissed } from './dismissed.ts';

const KEY = 'simcluster:announcements-dismissed';

function load(key: string): string[] {
	try {
		return readDismissed(localStorage.getItem(key));
	} catch {
		return [];
	}
}

class Dismissed {
	/** The records' addresses, newest first. */
	uris = $state.raw<string[]>([]);

	/** Where it is kept for the person now, or null for nobody. */
	#key: string | null = null;
	/** Hands the list to the account, once the settings have said how (src/lib/settings). */
	#send: ((uris: string[]) => void) | null = null;

	constructor() {
		if (typeof window === 'undefined') return;
		// Another tab dismissed one, or heard from the account.
		window.addEventListener('storage', (event) => {
			if (this.#key && event.key === this.#key) this.#merge(load(this.#key));
		});
	}

	/** Whose it is now: an account's DID, or null for nobody. */
	use(did: string | null) {
		const key = did ? `${KEY}:${did}` : null;
		if (key === this.#key) return;
		this.#key = key;
		this.uris = key ? load(key) : [];
	}

	add(uri: string) {
		if (!this.#key || !dismissedAhead([uri], this.uris)) return;
		this.#merge([uri]);
		this.#save();
		this.#send?.(this.uris);
	}

	keepWith(send: (uris: string[]) => void) {
		this.#send = send;
	}

	/** What the account holds: put together with what this browser has, and neither undoes the other. */
	take(uris: string[]) {
		if (!this.#key || !dismissedAhead(uris, this.uris)) return;
		this.#merge(uris);
		this.#save();
	}

	#merge(other: string[]) {
		if (dismissedAhead(other, this.uris)) this.uris = joinDismissed(this.uris, other)!;
	}

	/** Write it down, with whatever another tab wrote since. */
	#save() {
		if (!this.#key) return;
		try {
			const both = joinDismissed(load(this.#key), this.uris);
			localStorage.setItem(this.#key, JSON.stringify(both));
		} catch {
			// Still gone for this visit.
		}
	}
}

export const dismissed = new Dismissed();
