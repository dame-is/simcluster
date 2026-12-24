/**
 * What a person has chosen, on this device and, once they sign in, in their
 * account, so that every device they sign in on shares it (./prefs.ts lists
 * the choices).
 *
 * Signed out, the choices are kept in this browser. Signed in, they are also
 * kept in a personal space in the person's own account
 * (src/lib/atproto/settings-space.ts), and what the account holds wins. The
 * first time, choices made in this browser that the account has not made yet
 * are added to it, so signing in never undoes a choice.
 *
 * Whether other members see where someone is (presence) is the one choice
 * that keeps something from others, so it is handled with more care: until
 * the account has been read, or this browser remembers the answer for that
 * account, the rooms are told nothing, and say nothing about where this
 * person is (`known`).
 *
 * A status (src/lib/data/status.ts) is kept in the account only: a copy left
 * in a browser would bring back one cleared elsewhere.
 */

import type { OAuthSession } from '@atproto/oauth-client-browser';
import type { SettingsSpace } from '#lib/atproto/settings-space.ts';
import { untilLoaded } from '#lib/atproto/until-loaded.ts';
import { spaceFailure } from '#lib/atproto/xrpc.ts';
import { lastLookIn } from '#lib/away/away.ts';
import { away } from '#lib/away/away.svelte.ts';
import { client } from '#lib/clients/client.svelte.ts';
import { clock } from '#lib/data/clock.svelte.ts';
import { liveAt, statusOf, statusRecord, type Status } from '#lib/data/status.ts';
import { watching } from '#lib/news/watch.svelte.ts';
import { looked } from '#lib/news/looked.svelte.ts';
import { ahead } from '#lib/news/news.ts';
import { dismissedAhead } from '#lib/notifications/dismissed.ts';
import { dismissed } from '#lib/notifications/dismissed.svelte.ts';
import { disconnected } from '#lib/notifications/disconnected.svelte.ts';
import { seen } from '#lib/notifications/seen.svelte.ts';
import { theme } from '#lib/theme.svelte.ts';
import { tourAhead } from '#lib/tour/steps.ts';
import { tour } from '#lib/tour/tour.svelte.ts';
import {
	hiddenAt,
	isEmpty,
	merge,
	PREF_KEYS,
	prefsOf,
	type Mutes,
	type Presence,
	type Prefs
} from './prefs.ts';

/**
 * `local`: in this browser only (signed out). `denied`: this sign-in may not
 * use the settings space (signing in again fixes it). `unsupported`: the
 * person's host does not keep spaces. `error`: the last try failed, and it is
 * tried again.
 */
export type Sync = 'local' | 'reading' | 'synced' | 'saving' | 'denied' | 'unsupported' | 'error';

/** How long a read of the account is trusted before presence is said again. */
const FRESH_MS = 30_000;
/** How long a change waits for another before it is saved, so a run of presses is one write. */
const SAVE_WAIT_MS = 600;
/** How long after a failed read it is tried again, while the page is open. */
const RETRY_MS = 30_000;

/**
 * The presence choice this browser last knew for an account, so a reload
 * need not wait to know it: `shown`, `hidden`, or `hidden until` and a date.
 */
const PRESENCE_KEY = 'simcluster:presence:';
const UNTIL = 'hidden until ';

type Kept = { presence: Presence; until: number | null };

function keptPresence(did: string): Kept | null {
	try {
		const value = localStorage.getItem(PRESENCE_KEY + did);
		if (value === 'shown' || value === 'hidden') return { presence: value, until: null };
		const until = value?.startsWith(UNTIL) ? Date.parse(value.slice(UNTIL.length)) : NaN;
		return Number.isFinite(until) ? { presence: 'hidden', until } : null;
	} catch {
		return null;
	}
}

function keepPresence(did: string, { presence, until }: Kept) {
	try {
		const value =
			presence === 'hidden' && until !== null ? UNTIL + new Date(until).toISOString() : presence;
		localStorage.setItem(PRESENCE_KEY + did, value);
	} catch {
		// It is still known for this visit.
	}
}

class Settings {
	/** Whether other members see which room this person is in, as chosen. `hidden` says whether that holds now. */
	presence = $state<Presence>('shown');
	/** With `presence` hidden, when that runs out: null for hidden until they choose otherwise. */
	presenceUntil = $state<number | null>(null);
	/** The status this person set, even once its time is up: `liveStatus` says whether it stands now. */
	status = $state.raw<Status | null>(null);
	/** Whether `presence` is known for the account signed in: false while it is still being found out. */
	known = $state(true);
	/** These are kept only in the account, since only members use them. */
	mutes = $state<Mutes>('hide');
	/** Whether they asked for everything in a room, by Bluesky message and on a device (src/lib/push/here.svelte.ts). */
	roomMessages = $state(false);
	roomPushes = $state(false);
	sync = $state<Sync>('local');

	#session: OAuthSession | null = null;
	#remote: SettingsSpace | null = null;
	/** Changes made here that the account does not have yet. */
	#pending: Prefs = {};
	#readAt = 0;
	#reading: Promise<void> | null = null;
	#saving: Promise<void> | null = null;
	#saveTimer: ReturnType<typeof setTimeout> | undefined;
	#queued = false;
	#retryTimer: ReturnType<typeof setTimeout> | undefined;
	/** Counts saves, so a read that began before one finished is not laid over it. */
	#writes = 0;
	/** Whether the account has not been read yet since signing in. */
	#first = true;

	constructor() {
		// These are chosen elsewhere, and sent like a choice made here.
		looked.keepWith((roomsLooked) => this.set({ roomsLooked }));
		tour.keepWith((record) => this.set({ tour: record }));
		dismissed.keepWith((announcementsDismissed) => this.set({ announcementsDismissed }));
		disconnected.keepWith((blueskyNotifications) => this.set({ blueskyNotifications }));
		watching.keepWith((roomNews) => this.set({ roomNews }));
		// Someone coming back after a while: the account says whether they were on another device meanwhile.
		away.askWith(() => void this.refresh());
		if (typeof window === 'undefined') return;
		window.addEventListener('focus', this.#wake);
		document.addEventListener('visibilitychange', this.#wake);
		document.addEventListener('visibilitychange', this.#hide);
	}

	get hidden(): boolean {
		return hiddenAt(this.presence, this.presenceUntil, clock.now);
	}

	/** Hide where this person is, for so many milliseconds, or, given null, until they choose otherwise. */
	hide(forMs: number | null) {
		this.set({
			presence: 'hidden',
			presenceUntil: forMs === null ? null : new Date(Date.now() + forMs).toISOString()
		});
	}

	reveal() {
		this.set({ presence: 'shown', presenceUntil: null });
	}

	get liveStatus(): Status | null {
		return liveAt(this.status, clock.now);
	}

	setStatus(status: Status | null) {
		this.set({ status: status ? statusRecord(status) : null });
	}

	get inAccount(): boolean {
		return this.sync === 'synced' || this.sync === 'saving';
	}

	/** Make a choice: it holds here at once, and goes to the account a moment later. */
	set(patch: Prefs) {
		this.#apply(patch);
		if (!this.#session || this.sync === 'denied' || this.sync === 'unsupported') return;
		this.#pending = merge(this.#pending, patch);
		// Before the settings' code has arrived it is only kept: the first read of the account saves it.
		if (this.#remote) this.#queueSave();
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
		this.#queued = false;
		clearTimeout(this.#retryTimer);
		this.#remote = null;
		this.#pending = {};
		this.#readAt = 0;
		this.#first = true;
		this.#writes++;
		seen.use(session?.did ?? null);
		dismissed.use(session?.did ?? null);
		disconnected.use(session?.did ?? null);
		this.status = null;
		looked.use(session?.did ?? null);
		tour.use(session?.did ?? null);
		watching.use(session?.did ?? null);
		this.mutes = 'hide';
		this.roomMessages = this.roomPushes = false;
		away.use(session?.did ?? null, Math.max(0, ...Object.values(looked.rooms)));
		if (!session) {
			this.presence = 'shown';
			this.presenceUntil = null;
			this.known = true;
			this.sync = 'local';
			return;
		}
		const kept = keptPresence(session.did);
		this.presence = kept?.presence ?? 'shown';
		this.presenceUntil = kept?.until ?? null;
		this.known = kept !== null;
		this.sync = 'reading';
		const loaded = await untilLoaded(
			() => import('#lib/atproto/settings-space.ts'),
			() => this.#session === session,
			() => {
				this.sync = 'error';
				disconnected.settle(false);
			}
		);
		if (!loaded) return;
		this.#remote = new loaded.SettingsSpace(session);
		await this.refresh();
	}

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
		return this.known && !hiddenAt(this.presence, this.presenceUntil, Date.now());
	}

	#wake = () => {
		if (document.visibilityState === 'visible') void this.refresh(FRESH_MS / 2);
	};

	/**
	 * The tab is being put away, and may be closing: whatever is waiting to be
	 * saved goes now. It waits a turn first, for the room this tab was in to be
	 * marked looked at (src/routes/+layout.svelte does that as the tab hides).
	 */
	#hide = () => {
		if (document.visibilityState !== 'hidden') return;
		setTimeout(() => {
			if (!this.#queued) return;
			clearTimeout(this.#saveTimer);
			void this.#save();
		}, 0);
	};

	async #read() {
		const remote = this.#remote!;
		const writes = this.#writes;
		clearTimeout(this.#retryTimer);
		try {
			const raw = await remote.read();
			if (remote !== this.#remote) return;
			this.#readAt = Date.now();
			// The last time they looked in a room, on whichever device, as the account has it (src/lib/away).
			away.heard(lastLookIn(prefsOf(raw).roomsLooked));
			// A save that finished while this was being read is newer than what was read.
			if (writes === this.#writes) {
				const theirs = prefsOf(raw);
				if (this.#first) {
					this.#first = false;
					this.#pending = merge(this.#unsynced(theirs), this.#pending);
				}
				// What was changed here and not yet saved wins over what was read.
				// The account not naming one of these means another device may have
				// taken it away, so that is put here too.
				this.#apply(
					merge(
						{
							blueskyClient: null,
							presenceUntil: null,
							status: null,
							roomMessages: null,
							roomPushes: null,
							...theirs
						},
						this.#pending
					)
				);
			}
			this.known = true;
			disconnected.settle(true);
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
	 * account could not be reached stays hidden, for as long as they chose.
	 */
	#unsynced(theirs: Prefs): Prefs {
		const out: Prefs = {};
		if (!theirs.presence && this.hidden) {
			out.presence = 'hidden';
			if (this.presenceUntil !== null) {
				out.presenceUntil = new Date(this.presenceUntil).toISOString();
			}
		}
		if (!theirs.theme && theme.choice !== 'system') out.theme = theme.choice;
		if (!theirs.palette && theme.picked) out.palette = theme.picked;
		if (!theirs.blueskyClient && client.picked) out.blueskyClient = client.picked;
		if (!theirs.roomNews && watching.whose && watching.chosen) out.roomNews = watching.chosen;
		if (!theirs.awaySummary && away.pickedWay) out.awaySummary = away.pickedWay;
		if (!theirs.awayAfter && away.pickedAfter) out.awayAfter = away.pickedAfter;
		// Read further in this browser than the account says: the account catches up.
		const theirSeen = theirs.notificationsSeen ? Date.parse(theirs.notificationsSeen) : 0;
		if (seen.at > theirSeen) out.notificationsSeen = new Date(seen.at).toISOString();
		// The same for a room looked in here later than the account says, for the
		// tour, and for announcements dismissed here.
		if (ahead(looked.kept(), theirs.roomsLooked)) out.roomsLooked = looked.looks();
		if (tour.whose && tourAhead(tour.record, theirs.tour)) out.tour = tour.record;
		if (dismissedAhead(dismissed.uris, theirs.announcementsDismissed)) {
			out.announcementsDismissed = dismissed.uris;
		}
		const blueskyNotifications = disconnected.unsent(theirs.blueskyNotifications);
		if (blueskyNotifications) out.blueskyNotifications = blueskyNotifications;
		return out;
	}

	#apply(prefs: Prefs) {
		if (prefs.theme && prefs.theme !== theme.choice) theme.set(prefs.theme);
		if (prefs.palette && prefs.palette !== theme.picked) theme.setPalette(prefs.palette);
		if (prefs.blueskyClient !== undefined && prefs.blueskyClient !== client.picked) {
			if (prefs.blueskyClient === null) client.clear();
			else client.choose(prefs.blueskyClient);
		}
		if (prefs.notificationsSeen) seen.advance(Date.parse(prefs.notificationsSeen));
		if (prefs.announcementsDismissed) dismissed.take(prefs.announcementsDismissed);
		if (prefs.blueskyNotifications) disconnected.take(prefs.blueskyNotifications);
		if (prefs.status !== undefined) this.status = prefs.status ? statusOf(prefs.status) : null;
		if (prefs.roomsLooked) looked.take(prefs.roomsLooked);
		if (prefs.awaySummary && prefs.awaySummary !== away.pickedWay)
			away.chooseWay(prefs.awaySummary);
		if (prefs.awayAfter && prefs.awayAfter !== away.pickedAfter) away.chooseAfter(prefs.awayAfter);
		if (prefs.tour) tour.take(prefs.tour);
		if (prefs.roomNews) watching.take(prefs.roomNews);
		if (prefs.mutes) this.mutes = prefs.mutes;
		if (prefs.roomMessages !== undefined) this.roomMessages = prefs.roomMessages === true;
		if (prefs.roomPushes !== undefined) this.roomPushes = prefs.roomPushes === true;
		if (prefs.presence || prefs.presenceUntil !== undefined) {
			if (prefs.presence) this.presence = prefs.presence;
			if (prefs.presenceUntil !== undefined) {
				const until = prefs.presenceUntil ? Date.parse(prefs.presenceUntil) : NaN;
				this.presenceUntil = Number.isFinite(until) ? until : null;
			}
			const kept = { presence: this.presence, until: this.presenceUntil };
			if (this.#session) keepPresence(this.#session.did, kept);
		}
	}

	#queueSave() {
		clearTimeout(this.#saveTimer);
		this.#queued = true;
		this.#saveTimer = setTimeout(() => void this.#save(), SAVE_WAIT_MS);
	}

	async #save() {
		this.#queued = false;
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
				this.#failed(spaceFailure(e));
			}
		})().finally(() => (this.#saving = null));
		await this.#saving;
	}

	#failed(failure: 'denied' | 'unsupported' | 'error') {
		this.sync = failure;
		disconnected.settle(false);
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
