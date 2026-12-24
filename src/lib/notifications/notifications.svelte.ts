/**
 * Notifications: announcements for everyone, what happens in the group's
 * rooms for a member, and, for someone who allows it, their Bluesky
 * notifications, with those from the cluster marked. The bell among the
 * site's tools and the Notifications page both read this
 * (src/lib/ui/Header.svelte, src/routes/notifications/).
 *
 * - Announcements are read from each announcer's own server (ANNOUNCERS in
 *   src/lib/atproto/config.ts). They are public records, so this works
 *   signed out.
 * - The rooms' notifications are worked out from what the rooms already
 *   read (./group.ts).
 * - Bluesky's are asked of Bluesky's AppView through the person's own
 *   server, if their sign-in lets the site (account.notifying, ./bluesky.ts),
 *   unless they have disconnected them (./disconnected.svelte.ts).
 * - What happened while a member was away is one, for a member who chose
 *   to have it here rather than as a card (src/lib/away).
 * - Reports waiting in the back room are one, for a moderator who is signed
 *   in as the group (src/lib/moderation/waiting.svelte.ts).
 *
 * What is new is what is dated after the last time the list was looked at
 * (./seen.svelte.ts), and for Bluesky's, also after what the person has read
 * in their Bluesky app. An announcement someone signed in has dismissed
 * (./dismissed.svelte.ts) shows only in the list of announcements. Nothing here tells Bluesky what has been read: the
 * permission asked for covers listNotifications and nothing else.
 */

import { untrack } from 'svelte';
import { account } from '#lib/atproto/account.svelte.ts';
import { awayNote, due, summaryOf } from '#lib/away/away.ts';
import { away } from '#lib/away/away.svelte.ts';
import { vouched } from '#lib/away/vouched.svelte.ts';
import { ANNOUNCEMENT, ANNOUNCERS, NOTIFY_METHOD } from '#lib/atproto/config.ts';
import { group } from '#lib/atproto/group.svelte.ts';
import { moderation } from '#lib/atproto/moderation.svelte.ts';
import { nameOf } from '#lib/atproto/names.svelte.ts';
import { serverOf } from '#lib/atproto/servers.ts';
import { missingScope, own, refusalOf, remote } from '#lib/atproto/xrpc.ts';
import { clock } from '#lib/data/clock.svelte.ts';
import { store } from '#lib/data/store.svelte.ts';
import { waitingNote } from '#lib/moderation/waiting.ts';
import { waitingReports } from '#lib/moderation/waiting.svelte.ts';
import { looked } from '#lib/news/looked.svelte.ts';
import { profiles, shown, thumb, wantProfiles } from '#lib/directory/profiles.svelte.ts';
import { ask, getPosts, POSTS_PER_CALL } from '#lib/feed/appview.ts';
import { settings } from '#lib/settings/settings.svelte.ts';
import {
	ANNOUNCEMENT_MAX,
	PER_ANNOUNCER,
	announcementNotes,
	type Announcement
} from './announcements.ts';
import { REASONS, blueskyNotes, readSeenAt, subjectsOf, type BlueskyItem } from './bluesky.ts';
import { disconnected } from './disconnected.svelte.ts';
import { dismissed } from './dismissed.svelte.ts';
import { groupNotes, WINDOW_MS } from './group.ts';
import {
	FILTERS,
	isNewSince,
	together,
	unread,
	type Filter,
	type Note,
	type Who
} from './notes.ts';
import { readPages, readTexts } from './reading.ts';
import { seen } from './seen.svelte.ts';

export { ANNOUNCEMENT_MAX };

/** How often announcements are read again while the tab is looked at. */
const ANNOUNCE_MS = 5 * 60_000;
/** How often Bluesky is asked for new notifications while the tab is looked at. */
const BLUESKY_MS = 60_000;
/** And how often each is in a tab that is out of view, for the count in its title and its notices (./tell.svelte.ts). */
const ANNOUNCE_BEHIND_MS = 15 * 60_000;
const BLUESKY_BEHIND_MS = 5 * 60_000;
/** How long their account is given to say whether they are disconnected, in a browser that hasn't heard. */
const SETTLE_MS = 10_000;
/** How many pages of Bluesky notifications are read the first time, at most. */
const FIRST_PAGES = 4;
/** How many Bluesky notifications are kept at once. */
const KEEP = 400;
const TIMEOUT_MS = 10_000;
/** Where the list's filter is remembered, in this browser. */
const FILTER_KEY = 'simcluster:notifications-filter';

function readFilter(): Filter {
	try {
		const kept = localStorage.getItem(FILTER_KEY);
		return (FILTERS as readonly (string | null)[]).includes(kept) ? (kept as Filter) : 'all';
	} catch {
		return 'all';
	}
}

/**
 * `off`: not signed in. `ask`: this sign-in may not read them; allowing it
 * would. `disconnected`: it may, but they have stopped them showing here.
 * `loading`: the first read is under way. `live`: read, and asked again
 * every minute. `error`: the last read failed; it is tried again.
 */
export type BlueskyStatus = 'off' | 'ask' | 'disconnected' | 'loading' | 'live' | 'error';

const inView = () => document.visibilityState !== 'hidden';

/** What to call someone the Bluesky profiles this browser has know about. */
function whoFor(did: string): Who {
	const profile = shown(profiles.get(did));
	return {
		id: did,
		name: profile?.displayName?.trim() || profile?.handle || nameOf(did),
		...(profile?.handle ? { handle: profile.handle } : {}),
		...(profile?.avatar ? { avatar: thumb(profile.avatar) } : {})
	};
}

class Notifications {
	announcements = $state.raw<Announcement[]>([]);
	announced = $state(false);

	/** The person's Bluesky notifications as Bluesky gave them, newest first, before the cluster is picked out. */
	#items = $state.raw<BlueskyItem[]>([]);
	/** The words of the person's own posts their likes and reposts are about. */
	#posts = $state.raw<ReadonlyMap<string, string>>(new Map());
	/** Who is in the cluster: the Directory's accounts, with their pages. */
	#directory = $state.raw<ReadonlyMap<string, string> | null>(null);
	bluesky = $state<BlueskyStatus>('off');
	blueskyError = $state<string | null>(null);
	/** How far the person has read in their Bluesky app, as Bluesky last said. Only read; the site never moves it. */
	blueskySeen = $state(0);

	filter = $state<Filter>(readFilter());

	/** How far the list had been read when it was last opened: what is after this shows as new while it is open. */
	lastSeen = $state(0);
	/** How many places are showing the list now (the bell's panel, the page). */
	#watching = $state(0);

	busy = $state(false);
	/** What went wrong posting or taking down an announcement. */
	error = $state<string | null>(null);

	#announceTimer: ReturnType<typeof setTimeout> | undefined;
	#announceAt = 0;
	#blueskyTimer: ReturnType<typeof setTimeout> | undefined;
	#blueskyAt = 0;
	#blueskyFor: string | null = null;
	#started = false;

	get announcer(): boolean {
		return !!account.did && (ANNOUNCERS as readonly string[]).includes(account.did);
	}

	/** Every notification there is for this person, newest first. */
	notes = $derived.by((): Note[] => {
		// The clock ticks twice a minute, and what has only just come in would wait for it: a time
		// ahead of now is left out. So the clock says when to look again, and not what time it is.
		const now = Math.max(clock.now, Date.now());
		const lists: Note[][] = [announcementNotes(this.announcements, whoFor, dismissed.uris)];
		const me = store.me;
		if (me) {
			lists.push(groupNotes(store.db, me.id, { now, handle: account.handle, nameOf }));
			// Back after a while away, for a member who would have that here (src/lib/away).
			const back = away.back;
			if (away.way === 'notification' && store.settled && due(away.after, back, now) && vouched()) {
				const note = back && awayNote(summaryOf(store.db, me.id, back.since, now), back);
				if (note) lists.push([note]);
			}
		}
		const reports = waitingNote(waitingReports.list);
		if (reports) lists.push([reports]);
		const directory = this.#directory;
		if (this.#showsBluesky && directory) {
			const members = new Set(group.members?.map((m) => m.did) ?? []);
			lists.push(
				blueskyNotes(this.#items, {
					inCluster: (did) => directory.has(did) || members.has(did),
					directoryHref: (did) => {
						const slug = directory.get(did);
						return slug ? `/directory/${encodeURIComponent(slug)}` : null;
					},
					posts: this.#posts
				})
			);
		}
		return together(...lists);
	});

	get #showsBluesky(): boolean {
		return this.bluesky === 'loading' || this.bluesky === 'live' || this.bluesky === 'error';
	}

	unread = $derived(unread(this.notes, seen.at, this.blueskySeen));

	/** Whether a notification is new: dated after the list was last looked at, and for Bluesky's, after the Bluesky app was. */
	isNew(note: Note): boolean {
		return isNewSince(note, this.lastSeen, this.blueskySeen);
	}

	/** The filter as it applies now: someone signed out has only announcements, so sees them all. */
	get view(): Filter {
		return account.status === 'in' ? this.filter : 'all';
	}

	choose(filter: Filter) {
		this.filter = filter;
		try {
			localStorage.setItem(FILTER_KEY, filter);
		} catch {
			// Kept for this visit.
		}
	}

	/** The announcement a notification was made from, while it is still up. */
	announcementOf(note: Note): Announcement | undefined {
		return this.announcements.find((one) => `announcement ${one.uri}` === note.id);
	}

	/** Take an announcement out of the notifications, for this person only. The list of announcements keeps it. */
	dismiss(note: Note) {
		const one = this.announcementOf(note);
		if (one) dismissed.add(one.uri);
	}

	/** Start reading announcements, and keep up with whoever signs in. Once per page load. */
	start() {
		if (this.#started || typeof window === 'undefined') return;
		this.#started = true;
		document.addEventListener('visibilitychange', this.#wake);
		void this.#announce();
		$effect.root(() => {
			// Bluesky, for whoever is signed in and allows it, unless they have disconnected it,
			// here, in another tab or on another device.
			$effect(() => {
				const did = account.session?.did ?? null;
				const allows = account.notifying;
				disconnected.use(did);
				if (allows === 'yes') untrack(() => disconnected.allowed());
				void disconnected.yes;
				void disconnected.known;
				untrack(() => this.#keepBluesky(did, allows));
			});
			// The queue of reports, for whoever may read it as the group.
			$effect(() => {
				const session = moderation.powers.read ? account.groupSession : null;
				untrack(() => waitingReports.keep(session));
			});
			// The list moves on while it is being looked at, which one in a tab out of view isn't.
			$effect(() => {
				if (this.#watching > 0 && looked.visible && this.notes.length)
					untrack(() => this.#markSeen());
			});
		});
	}

	/**
	 * Something is showing the list: what is new is kept as new while it
	 * shows, and the bell is cleared. Returns what to call when it stops.
	 */
	watch(): () => void {
		this.lastSeen = seen.at;
		this.#watching++;
		this.#markSeen();
		let done = false;
		return () => {
			if (done) return;
			done = true;
			this.#watching--;
		};
	}

	#markSeen() {
		const newest = this.notes.reduce((most, note) => Math.max(most, note.at), 0);
		if (!seen.advance(newest)) return;
		if (account.status === 'in')
			settings.set({ notificationsSeen: new Date(newest).toISOString() });
	}

	#wake = () => {
		if (!inView()) return;
		// What was asked only a moment ago is asked again when its time comes, not at every return.
		const announced = Date.now() - this.#announceAt;
		if (announced > ANNOUNCE_MS / 2) void this.#announce();
		else this.#announceIn(ANNOUNCE_MS - announced);
		const did = this.#blueskyFor;
		if (!did || !this.#showsBluesky) return;
		const polled = Date.now() - this.#blueskyAt;
		if (polled > BLUESKY_MS / 2) void this.#pollBluesky(did, false);
		else this.#pollBlueskyIn(did, BLUESKY_MS - polled);
	};

	/* ── Announcements ── */

	#announceIn(wait: number) {
		clearTimeout(this.#announceTimer);
		this.#announceTimer = setTimeout(() => void this.#announce(), wait);
	}

	async #announce() {
		clearTimeout(this.#announceTimer);
		this.#announceAt = Date.now();
		try {
			if (ANNOUNCERS.length) wantProfiles(ANNOUNCERS);
			const now = Date.now();
			const lists = await Promise.all(
				ANNOUNCERS.map(async (did) => {
					const pds = await serverOf(did);
					if (!pds) return null;
					try {
						const answer: { records?: unknown[] } = await remote(
							pds,
							'com.atproto.repo.listRecords',
							{
								query: { repo: did, collection: ANNOUNCEMENT, limit: PER_ANNOUNCER },
								signal: AbortSignal.timeout(TIMEOUT_MS)
							}
						);
						if (!answer?.records?.length) return [];
						const { readAnnouncements } = await import('./announce.ts');
						return readAnnouncements(did, answer, now);
					} catch (e) {
						console.warn('Announcements', did, e);
						return null;
					}
				})
			);
			// An announcer whose server did not answer keeps what was read from it before.
			const kept = new Map<string, Announcement[]>();
			for (const one of this.announcements) kept.set(one.did, [...(kept.get(one.did) ?? []), one]);
			this.announcements = ANNOUNCERS.flatMap((did, i) => lists[i] ?? kept.get(did) ?? [])
				.filter((one) => one.until === null || one.until > now)
				.sort((a, b) => b.at - a.at);
		} finally {
			this.announced = true;
			this.#announceIn(inView() ? ANNOUNCE_MS : ANNOUNCE_BEHIND_MS);
		}
	}

	/**
	 * Post an announcement, as the signed-in announcer: a public record in
	 * their own repo. True once their server has it.
	 */
	async announce(text: string, link: string, until: number | null): Promise<boolean> {
		const session = account.session;
		if (!session || !this.announcer || this.busy) return false;
		if (account.announcing === 'no') {
			void account.allowAnnouncing();
			return false;
		}
		this.busy = true;
		this.error = null;
		try {
			const { makeAnnouncement, readAnnouncements } = await import('./announce.ts');
			const made = makeAnnouncement(text, link, until);
			if (!made) return false;
			await own(session, 'com.atproto.repo.createRecord', {
				body: {
					repo: session.did,
					collection: ANNOUNCEMENT,
					rkey: made.rkey,
					record: made.record,
					validate: false
				}
			});
			const [one] = readAnnouncements(
				session.did,
				{
					records: [{ uri: `at://${session.did}/${ANNOUNCEMENT}/${made.rkey}`, value: made.record }]
				},
				Date.now()
			);
			if (one) this.announcements = [one, ...this.announcements];
			return true;
		} catch (e) {
			this.#refused(e, 'The announcement could not be posted.');
			return false;
		} finally {
			this.busy = false;
		}
	}

	async withdraw(one: Announcement): Promise<boolean> {
		const session = account.session;
		if (!session || one.did !== session.did || this.busy) return false;
		if (account.announcing === 'no') {
			void account.allowAnnouncing();
			return false;
		}
		this.busy = true;
		this.error = null;
		try {
			await own(session, 'com.atproto.repo.deleteRecord', {
				body: { repo: session.did, collection: ANNOUNCEMENT, rkey: one.rkey }
			});
			this.announcements = this.announcements.filter((a) => a.uri !== one.uri);
			return true;
		} catch (e) {
			this.#refused(e, 'The announcement could not be taken down.');
			return false;
		} finally {
			this.busy = false;
		}
	}

	#refused(e: unknown, fallback: string) {
		console.warn('Announcement', e);
		const { error, status } = refusalOf(e);
		if (missingScope(error) || status === 403) {
			account.cannotAnnounce();
			this.error = 'Your sign-in does not allow posting announcements yet.';
		} else {
			this.error = fallback;
		}
	}

	/* ── Bluesky ── */

	/** Stop reading and showing them, at once and wherever they sign in. */
	disconnectBluesky() {
		disconnected.set(true);
	}

	/** Show them, by way of the person's server if this sign-in may not read them. */
	connectBluesky() {
		if (account.notifying !== 'no') return disconnected.set(false);
		disconnected.ask();
		void account.allowNotifying();
	}

	/**
	 * Goes up each time what was read is forgotten, so that what was asked
	 * before then is let go when it answers, even where they have connected
	 * again since.
	 */
	#turn = 0;

	#forgetBluesky() {
		this.#turn++;
		this.#blueskyAt = 0;
		this.#items = [];
		this.#posts = new Map();
		this.blueskySeen = 0;
		this.blueskyError = null;
	}

	#keepBluesky(did: string | null, allows: 'yes' | 'no' | 'unknown') {
		const same = did === this.#blueskyFor;
		// Nothing has changed for a list that is live: the next read keeps its time.
		if (same && allows !== 'no' && !disconnected.yes && this.bluesky === 'live') return;
		clearTimeout(this.#blueskyTimer);
		if (!same) {
			this.#blueskyFor = did;
			this.#forgetBluesky();
		}
		if (!did) {
			this.bluesky = 'off';
			return;
		}
		if (allows === 'no') {
			this.bluesky = 'ask';
			return;
		}
		if (disconnected.yes) {
			this.bluesky = 'disconnected';
			this.#forgetBluesky();
			return;
		}
		this.bluesky = 'loading';
		if (!disconnected.known) {
			// Their account says, once it is read. One that doesn't answer isn't waited for all visit.
			this.#blueskyTimer = setTimeout(() => disconnected.settle(false), SETTLE_MS);
			return;
		}
		// Until the scope is read the answer is unknown: wait a moment before trying, so a
		// sign-in without it does not ask, then wait for the server to say no.
		const wait = allows === 'unknown' ? 1500 : 0;
		this.#blueskyTimer = setTimeout(() => void this.#pollBluesky(did, true), wait);
	}

	async #cluster(): Promise<ReadonlyMap<string, string>> {
		if (this.#directory) return this.#directory;
		const { loadDirectory } = await import('#lib/directory/load.ts');
		const directory = await loadDirectory();
		this.#directory = new Map(directory.members.map((m) => [m.did, m.slug]));
		return this.#directory;
	}

	#pollBlueskyIn(did: string, wait: number) {
		clearTimeout(this.#blueskyTimer);
		this.#blueskyTimer = setTimeout(() => void this.#pollBluesky(did, false), wait);
	}

	async #pollBluesky(did: string, first: boolean) {
		clearTimeout(this.#blueskyTimer);
		const session = account.session;
		if (!session || session.did !== did || did !== this.#blueskyFor) return;
		if (disconnected.yes || !disconnected.known) return;
		if (account.notifying === 'no') {
			this.bluesky = 'ask';
			return;
		}
		this.#blueskyAt = Date.now();
		const turn = this.#turn;
		const wanted = () => turn === this.#turn && !disconnected.yes;
		try {
			// Who is in the cluster is read alongside, and waited for before the list is shown: if it
			// fails, it is thrown there.
			const cluster = this.#cluster();
			cluster.catch(() => {});
			const now = Date.now();
			const since = now - WINDOW_MS;
			// The reasons the site knows. A kind Bluesky adds later is left out until the site learns it.
			const read = await readPages(
				async (cursor) => {
					const answer = await ask<{ cursor?: unknown } | null>({ session }, NOTIFY_METHOD, {
						limit: 100,
						...(cursor ? { cursor } : {}),
						reasons: [...REASONS]
					});
					// The first page says how far they have read, which holds even if a later one fails.
					if (!cursor && wanted())
						this.blueskySeen = Math.max(this.blueskySeen, readSeenAt(answer));
					return answer;
				},
				{ pages: first || !this.#items.length ? FIRST_PAGES : 1, now, since, wanted }
			);
			if (!read) return;
			await cluster;
			if (!wanted()) return;
			const byUri = new Map(this.#items.map((item) => [`${item.reason} ${item.uri}`, item]));
			for (const item of read) byUri.set(`${item.reason} ${item.uri}`, item);
			this.#items = [...byUri.values()]
				.filter((item) => item.at > since)
				.sort((a, b) => b.at - a.at)
				.slice(0, KEEP);
			this.bluesky = 'live';
			this.blueskyError = null;
			void this.#readPosts(wanted);
		} catch (e) {
			if (!wanted()) return;
			console.warn('Bluesky notifications', e);
			const { error, status } = refusalOf(e);
			if (missingScope(error) || status === 401 || status === 403) {
				account.cannotNotify();
				this.bluesky = 'ask';
				return;
			}
			this.bluesky = this.#items.length ? 'live' : 'error';
			this.blueskyError = 'Bluesky did not answer just now. It is asked again in a minute.';
		}
		this.#pollBlueskyIn(did, inView() ? BLUESKY_MS : BLUESKY_BEHIND_MS);
	}

	/** The words of the posts that likes and reposts are about, through the person's own server. */
	async #readPosts(wanted: () => boolean) {
		const session = account.session;
		const want = subjectsOf(this.#items).filter((uri) => !this.#posts.has(uri));
		if (!session || !want.length) return;
		const found = await readTexts(
			want,
			POSTS_PER_CALL,
			(uris) => getPosts({ session }, uris),
			wanted
		);
		if (found) this.#posts = new Map([...this.#posts, ...found]);
	}
}

export const notifications = new Notifications();
