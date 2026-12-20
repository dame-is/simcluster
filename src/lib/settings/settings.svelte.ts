/**
 * What a person has chosen, on this device and, once they sign in, in their
 * account, so that every device they sign in on shares it.
 *
 * Signed out, the choices are kept in this browser, as they always were
 * (the theme in src/lib/theme.svelte.ts, the app Bluesky links open in in
 * src/lib/clients). The app is the one choice that can be taken back
 * (`blueskyClient: null`), so that the person's Aturi declaration decides
 * again, or the site asks. Signed in, they are also kept in a personal space in the
 * person's own account (src/lib/atproto/settings-space.ts), and what the
 * account holds wins: it is read when they sign in, again whenever the page
 * is looked at after a while away, and before this tab says where they are.
 * The first time, choices made in this browser that the account has not
 * made yet are added to it, so signing in never undoes a choice.
 *
 * Whether other members see where someone is (presence) is the one choice
 * that keeps something from others, so it is handled with more care: until
 * the account has been read, or this browser remembers the answer for that
 * account, the rooms are told nothing, and say nothing about where this
 * person is (`known`).
 */

import type { OAuthSession } from '@atproto/oauth-client-browser';
import type { SettingsSpace } from '#lib/atproto/settings-space.ts';
import { spaceFailure } from '#lib/atproto/xrpc.ts';
import { client } from '#lib/clients/client.svelte.ts';
import { seen } from '#lib/notifications/seen.svelte.ts';
import { theme } from '#lib/theme.svelte.ts';
import { isEmpty, merge, PREF_KEYS, prefsOf, type Presence, type Prefs } from './prefs.ts';

/**
 * Where the choices are kept. `local`: in this browser only (signed out).
 * `reading` and `saving`: on their way to or from the account. `synced`:
 * the account has them. `denied`: this sign-in may not use the settings
 * space (signing in again fixes it). `unsupported`: the person's host does
 * not keep spaces. `error`: the last try failed, and it is tried again.
 */
export type Sync = 'local' | 'reading' | 'synced' | 'saving' | 'denied' | 'unsupported' | 'error';

/** How long a read of the account is trusted before presence is said again. */
const FRESH_MS = 30_000;
/** How long a change waits for another before it is saved, so a run of presses is one write. */
const SAVE_WAIT_MS = 600;
/** How long after a failed read it is tried again, while the page is open. */
const RETRY_MS = 30_000;

/** The presence choice this browser last knew for an account, so a reload need not wait to know it. */
const PRESENCE_KEY = 'simcluster:presence:';

function keptPresence(did: string): Presence | null {
	try {
		const value = localStorage.getItem(PRESENCE_KEY + did);
		return value === 'shown' || value === 'hidden' ? value : null;
	} catch {
		return null;
	}
}

function keepPresence(did: string, presence: Presence) {
	try {
		localStorage.setItem(PRESENCE_KEY + did, presence);
	} catch {
		// It is still known for this visit.
	}
}

class Settings {
	/** Whether other members see which room this person is in. */
	presence = $state<Presence>('shown');
	/** Whether `presence` is known for the account signed in: false while it is still being found out. */
	known = $state(true);
	/** Where the choices are kept, and how that is going. */
	sync = $state<Sync>('local');

	#session: OAuthSession | null = null;
	#remote: SettingsSpace | null = null;
	/** Changes made here that the account does not have yet. */
	#pending: Prefs = {};
	#readAt = 0;
	#reading: Promise<void> | null = null;
	#saving: Promise<void> | null = null;
	#saveTimer: ReturnType<typeof setTimeout> | undefined;
	#retryTimer: ReturnType<typeof setTimeout> | undefined;
	/** Counts saves, so a read that began before one finished is not laid over it. */
	#writes = 0;
	/** Whether the account has not been read yet since signing in. */
	#first = true;

	constructor() {
		if (typeof window === 'undefined') return;
		window.addEventListener('focus', this.#wake);
		document.addEventListener('visibilitychange', this.#wake);
	}

	/** Whether the choices are in the person's account, rather than only in this browser. */
	get inAccount(): boolean {
		return this.sync === 'synced' || this.sync === 'saving';
	}

	/** Make a choice: it holds here at once, and goes to the account a moment later. */
	set(patch: Prefs) {
		this.#apply(patch);
		if (!this.#remote) return;
		this.#pending = merge(this.#pending, patch);
		this.#queueSave();
	}

	/**
	 * Keep the choices for whoever is signed in now, or for nobody. A new
	 * session for the same account (after signing in again to grant more) is
	 * started afresh too, since it may be allowed what the last was not.
	 */
	async connect(session: OAuthSession | null) {
		if (session === this.#session) return;
		this.#session = session;
		clearTimeout(this.#saveTimer);
		clearTimeout(this.#retryTimer);
		this.#remote = null;
		this.#pending = {};
		this.#readAt = 0;
		this.#first = true;
		this.#writes++;
		seen.use(session?.did ?? null);
		if (!session) {
			this.presence = 'shown';
			this.known = true;
			this.sync = 'local';
			return;
		}
		const kept = keptPresence(session.did);
		this.presence = kept ?? 'shown';
		this.known = kept !== null;
		this.sync = 'reading';
		let loaded: typeof import('#lib/atproto/settings-space.ts');
		try {
			loaded = await import('#lib/atproto/settings-space.ts');
		} catch {
			if (this.#session === session) this.#failed('error');
			return;
		}
		if (this.#session !== session) return;
		this.#remote = new loaded.SettingsSpace(session);
		await this.refresh();
	}

	/** Read the account's choices again, unless they were read in the last `within` milliseconds. */
	refresh(within = 0): Promise<void> {
		if (!this.#remote) return Promise.resolve();
		if (this.#reading) return this.#reading;
		if (Date.now() - this.#readAt < within) return Promise.resolve();
		this.#reading = this.#read().finally(() => (this.#reading = null));
		return this.#reading;
	}

	/**
	 * Whether this tab may say where the person is, right now: the account
	 * is read again first if the last read is more than a little while old,
	 * so a choice made on another device holds here before anything is said.
	 */
	async mayShow(): Promise<boolean> {
		await this.refresh(FRESH_MS);
		return this.known && this.presence === 'shown';
	}

	#wake = () => {
		if (document.visibilityState === 'visible') void this.refresh(FRESH_MS / 2);
	};

	async #read() {
		const remote = this.#remote!;
		const writes = this.#writes;
		clearTimeout(this.#retryTimer);
		try {
			const raw = await remote.read();
			if (remote !== this.#remote) return;
			this.#readAt = Date.now();
			// A save that finished while this was being read is newer than what was read.
			if (writes === this.#writes) {
				const theirs = prefsOf(raw);
				if (this.#first) {
					this.#first = false;
					this.#pending = merge(this.#unsynced(theirs), this.#pending);
				}
				// What was changed here and not yet saved wins over what was read. The
				// account not naming an app means none is picked (another device may
				// have taken the pick away), so that is put here too.
				this.#apply(merge({ blueskyClient: null, ...theirs }, this.#pending));
			}
			this.known = true;
			if (!this.#saving) this.sync = 'synced';
			if (!isEmpty(this.#pending) && !this.#saving) this.#queueSave();
		} catch (e) {
			if (remote !== this.#remote) return;
			console.warn('Settings', e);
			this.#failed(spaceFailure(e));
		}
	}

	/**
	 * What was chosen in this browser that the account has not chosen at
	 * all. Presence goes only one way: someone who hid themselves while the
	 * account could not be reached stays hidden.
	 */
	#unsynced(theirs: Prefs): Prefs {
		const out: Prefs = {};
		if (!theirs.presence && this.presence === 'hidden') out.presence = 'hidden';
		if (!theirs.theme && theme.choice !== 'system') out.theme = theme.choice;
		if (!theirs.palette && theme.picked) out.palette = theme.picked;
		if (!theirs.blueskyClient && client.picked) out.blueskyClient = client.picked;
		// Read further in this browser than the account says: the account catches up.
		const theirSeen = theirs.notificationsSeen ? Date.parse(theirs.notificationsSeen) : 0;
		if (seen.at > theirSeen) out.notificationsSeen = new Date(seen.at).toISOString();
		return out;
	}

	/** Put choices on this device. */
	#apply(prefs: Prefs) {
		if (prefs.theme && prefs.theme !== theme.choice) theme.set(prefs.theme);
		if (prefs.palette && prefs.palette !== theme.picked) theme.setPalette(prefs.palette);
		if (prefs.blueskyClient !== undefined && prefs.blueskyClient !== client.picked) {
			if (prefs.blueskyClient === null) client.clear();
			else client.choose(prefs.blueskyClient);
		}
		if (prefs.notificationsSeen) seen.advance(Date.parse(prefs.notificationsSeen));
		if (prefs.presence) {
			this.presence = prefs.presence;
			if (this.#session) keepPresence(this.#session.did, prefs.presence);
		}
	}

	#queueSave() {
		clearTimeout(this.#saveTimer);
		this.#saveTimer = setTimeout(() => void this.#save(), SAVE_WAIT_MS);
	}

	async #save() {
		if (this.#saving) {
			void this.#saving.then(() => this.#queueSave());
			return;
		}
		const remote = this.#remote;
		const patch = this.#pending;
		if (!remote || isEmpty(patch)) return;
		this.sync = 'saving';
		this.#saving = (async () => {
			try {
				await remote.write(patch);
				if (remote !== this.#remote) return;
				this.#writes++;
				this.#readAt = Date.now();
				// What was sent is saved, unless it was changed again on the way.
				const left: Prefs = {};
				for (const key of PREF_KEYS) {
					const value = this.#pending[key];
					if (value !== undefined && value !== patch[key]) Object.assign(left, { [key]: value });
				}
				this.#pending = left;
				this.sync = 'synced';
				if (!isEmpty(left)) this.#queueSave();
			} catch (e) {
				if (remote !== this.#remote) return;
				console.warn('Settings save', e);
				// What was not saved is kept, to send with the next try.
				this.#failed(spaceFailure(e));
			}
		})().finally(() => (this.#saving = null));
		await this.#saving;
	}

	#failed(failure: 'denied' | 'unsupported' | 'error') {
		this.sync = failure;
		if (failure === 'error') {
			clearTimeout(this.#retryTimer);
			this.#retryTimer = setTimeout(() => void this.refresh(), RETRY_MS);
			return;
		}
		// Asking again will not help until they sign in again (or move host):
		// the choices stay in this browser, and presence goes by what it knows.
		this.#remote = null;
		this.known = true;
	}
}

export const settings = new Settings();
