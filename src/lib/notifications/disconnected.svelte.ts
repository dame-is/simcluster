/**
 * Whether the person in this browser has disconnected their Bluesky
 * notifications: the site then neither asks for them nor shows them, though
 * their sign-in may still allow it (./notifications.svelte.ts). It is kept in
 * this browser for each account and shared by its tabs, like the permission,
 * which belongs to this browser's sign-in and no other.
 *
 * Someone who has taken the permission back as well has to go to their server
 * to connect them again. Until they come back with it they are still
 * disconnected, since they may turn back there; that they went is kept beside
 * it (`asked`).
 */

const KEY = 'simcluster:bluesky-notes-disconnected';

/** What is kept: disconnected, or disconnected and gone to allow them again. */
type Kept = 'yes' | 'asked' | null;

function load(key: string): Kept {
	try {
		const kept = localStorage.getItem(key);
		return kept === 'yes' || kept === 'asked' ? kept : null;
	} catch {
		return null;
	}
}

class Disconnected {
	#now = $state<Kept>(null);
	/** Whether the browser would not keep the last choice, which then holds only until the page is closed. */
	unkept = $state(false);

	/** Where it is kept for the person now, or null for nobody. */
	#key: string | null = null;
	/** What the browser would not keep, by where it would have been. */
	#here = new Map<string, Kept>();

	constructor() {
		if (typeof window === 'undefined') return;
		window.addEventListener('storage', (event) => {
			if (this.#key && event.key === this.#key) this.#read(this.#key);
		});
	}

	get yes(): boolean {
		return this.#now !== null;
	}

	/** Whose it is now: an account's DID, or null for nobody. */
	use(did: string | null) {
		const key = did ? `${KEY}:${did}` : null;
		if (key === this.#key) return;
		this.#key = key;
		this.#read(key);
	}

	#read(key: string | null) {
		this.unkept = !!key && this.#here.has(key);
		this.#now = !key ? null : this.unkept ? this.#here.get(key)! : load(key);
	}

	set(yes: boolean) {
		this.#keep(yes ? 'yes' : null);
	}

	/** They are off to their server to allow them again. */
	ask() {
		if (this.yes) this.#keep('asked');
	}

	/** Their sign-in may read them: if that is what they went for, they are connected again. */
	allowed() {
		if (this.#now === 'asked') this.#keep(null);
	}

	#keep(now: Kept) {
		const key = this.#key;
		if (!key) return;
		this.#now = now;
		try {
			if (now) localStorage.setItem(key, now);
			else localStorage.removeItem(key);
			this.#here.delete(key);
			this.unkept = false;
		} catch {
			this.#here.set(key, now);
			this.unkept = true;
		}
	}
}

export const disconnected = new Disconnected();
