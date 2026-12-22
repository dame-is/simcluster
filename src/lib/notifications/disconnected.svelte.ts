/**
 * Whether the person in this browser has disconnected their Bluesky
 * notifications: the site then neither asks for them nor shows them, though
 * their sign-in may still allow it (./notifications.svelte.ts). It is kept in
 * this browser for each account and shared by its tabs, like the permission,
 * which belongs to this browser's sign-in and no other.
 */

const KEY = 'simcluster:bluesky-notes-disconnected';

function load(key: string): boolean {
	try {
		return localStorage.getItem(key) === 'yes';
	} catch {
		return false;
	}
}

class Disconnected {
	yes = $state(false);

	/** Where it is kept for the person now, or null for nobody. */
	#key: string | null = null;

	constructor() {
		if (typeof window === 'undefined') return;
		window.addEventListener('storage', (event) => {
			if (this.#key && event.key === this.#key) this.yes = load(this.#key);
		});
	}

	/** Whose it is now: an account's DID, or null for nobody. */
	use(did: string | null) {
		const key = did ? `${KEY}:${did}` : null;
		if (key === this.#key) return;
		this.#key = key;
		this.yes = !!key && load(key);
	}

	set(yes: boolean) {
		if (!this.#key) return;
		this.yes = yes;
		try {
			if (yes) localStorage.setItem(this.#key, 'yes');
			else localStorage.removeItem(this.#key);
		} catch {
			// Kept until the page is closed, or someone else signs in on it.
		}
	}
}

export const disconnected = new Disconnected();
