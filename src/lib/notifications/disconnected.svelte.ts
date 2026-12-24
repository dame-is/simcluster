/**
 * Whether the person has disconnected their Bluesky notifications: the site
 * then neither asks for them nor shows them, though every sign-in lets it
 * (./notifications.svelte.ts). It is kept in this browser for each account,
 * shared by its tabs, and in the person's account with their other settings
 * (`blueskyNotifications`, src/lib/settings), so disconnecting them on a
 * phone holds on a laptop too.
 *
 * A browser that has never heard which it is waits for the account to say
 * before anything is read (`known`), so someone who has disconnected them
 * doesn't see them come and go on each new device. One that has heard goes by
 * that, and changes if the account says otherwise.
 *
 * Someone whose sign-in is from before every sign-in could read them has to
 * go to their server to connect them. Until they come back they are still
 * disconnected, since they may turn back there; that they went is kept beside
 * it (`asked`).
 *
 * Like ./dismissed.svelte.ts it knows nothing of the account or the settings:
 * the settings hand it what the account holds, and it hands them what to send.
 */

import type { BlueskyNotifications } from '#lib/settings/prefs.ts';

const KEY = 'simcluster:bluesky-notes-disconnected';

/**
 * What is kept: disconnected, disconnected and gone to allow them again, or
 * not disconnected as far as this browser has heard. Null: it hasn't.
 */
type Kept = 'yes' | 'asked' | 'no' | null;

function load(key: string): Kept {
	try {
		const kept = localStorage.getItem(key);
		return kept === 'yes' || kept === 'asked' || kept === 'no' ? kept : null;
	} catch {
		return null;
	}
}

class Disconnected {
	#now = $state<Kept>(null);
	/** Whether the account has answered, or can't. */
	#settled = $state(false);
	/** Whether the browser would not keep the last choice, which then holds only until the page is closed. */
	unkept = $state(false);

	/** Where it is kept for the person now, or null for nobody. */
	#key: string | null = null;
	/** What the browser would not keep, by where it would have been. */
	#here = new Map<string, Kept>();
	/** Hands a choice to the account, once the settings have said how (src/lib/settings). */
	#send: ((choice: BlueskyNotifications) => void) | null = null;
	/** A choice made here before the account had answered. */
	#early: BlueskyNotifications | null = null;

	constructor() {
		if (typeof window === 'undefined') return;
		window.addEventListener('storage', (event) => {
			if (this.#key && event.key === this.#key) this.#read(this.#key);
		});
	}

	get yes(): boolean {
		return this.#now === 'yes' || this.#now === 'asked';
	}

	/** Whether `yes` can be gone by: this browser has heard which it is, or there is nothing more to hear. */
	get known(): boolean {
		return this.#now !== null || this.#settled;
	}

	/** Whose it is now: an account's DID, or null for nobody. */
	use(did: string | null) {
		const key = did ? `${KEY}:${did}` : null;
		if (key === this.#key) return;
		this.#key = key;
		this.#settled = false;
		this.#early = null;
		this.#read(key);
	}

	#read(key: string | null) {
		this.unkept = !!key && this.#here.has(key);
		this.#now = !key ? null : this.unkept ? this.#here.get(key)! : load(key);
	}

	set(yes: boolean) {
		if (!this.#key) return;
		this.#keep(yes ? 'yes' : 'no');
		const choice = yes ? 'hide' : 'show';
		if (!this.#settled) this.#early = choice;
		this.#send?.(choice);
	}

	/** They are off to their server to allow them again. */
	ask() {
		if (this.yes) this.#keep('asked');
	}

	/** Their sign-in may read them: if that is what they went for, they are connected again. */
	allowed() {
		if (this.#now === 'asked') this.set(false);
	}

	keepWith(send: (choice: BlueskyNotifications) => void) {
		this.#send = send;
	}

	/** What the account holds, which wins over what this browser had. */
	take(choice: BlueskyNotifications) {
		if (choice === 'show' ? this.#now !== 'no' : !this.yes) {
			this.#keep(choice === 'show' ? 'no' : 'yes');
		}
	}

	/**
	 * The account has answered, or can't. Where it `answered` and had nothing to
	 * say they are not disconnected, which is kept so that the next visit need
	 * not wait to hear it again.
	 */
	settle(answered: boolean) {
		this.#settled = true;
		if (answered && this.#now === null) this.#keep('no');
	}

	/**
	 * What the account should be told when it is first read: a choice made here
	 * before it was, or that they are disconnected where the account has made no
	 * choice. Asked once.
	 */
	unsent(theirs: BlueskyNotifications | undefined): BlueskyNotifications | null {
		const early = this.#early;
		this.#early = null;
		if (early) return early === theirs ? null : early;
		return !theirs && this.yes ? 'hide' : null;
	}

	#keep(now: Exclude<Kept, null>) {
		const key = this.#key;
		if (!key) return;
		this.#now = now;
		try {
			localStorage.setItem(key, now);
			this.#here.delete(key);
			this.unkept = false;
		} catch {
			this.#here.set(key, now);
			this.unkept = true;
		}
	}
}

export const disconnected = new Disconnected();
