/**
 * Notifications: announcements for everyone, and what happens in the group's
 * rooms for a member. The bell among the site's tools and the Notifications
 * page both read this (src/lib/ui/Header.svelte, src/routes/notifications/).
 *
 * - Announcements are read from each announcer's own server (ANNOUNCERS in
 *   src/lib/atproto/config.ts). They are public records, so this works
 *   signed out.
 * - The rooms' notifications are worked out from what the rooms already
 *   read (./group.ts).
 * - What happened while a member was away is one, for a member who chose
 *   to have it here rather than as a card (src/lib/away).
 * - Reports waiting in the back room are one, for a moderator who is signed
 *   in as the group (src/lib/moderation/waiting.svelte.ts).
 *
 * What is new is what is dated after the last time the list was looked at
 * (./seen.svelte.ts). An announcement someone signed in has dismissed
 * (./dismissed.svelte.ts) shows only in the list of announcements.
 */

import { untrack } from 'svelte';
import { account } from '#lib/atproto/account.svelte.ts';
import { awayNote, due, summaryOf } from '#lib/away/away.ts';
import { away } from '#lib/away/away.svelte.ts';
import { vouched } from '#lib/away/vouched.svelte.ts';
import { ANNOUNCEMENT, ANNOUNCERS } from '#lib/atproto/config.ts';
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
import { settings } from '#lib/settings/settings.svelte.ts';
import {
	ANNOUNCEMENT_MAX,
	PER_ANNOUNCER,
	announcementNotes,
	type Announcement
} from './announcements.ts';
import { dismissed } from './dismissed.svelte.ts';
import { groupNotes } from './group.ts';
import {
	FILTERS,
	isNewSince,
	together,
	unread,
	type Filter,
	type Note,
	type Who
} from './notes.ts';
import { seen } from './seen.svelte.ts';

export { ANNOUNCEMENT_MAX };

/** How often announcements are read again while the tab is looked at. */
const ANNOUNCE_MS = 5 * 60_000;
/** And how often in a tab that is out of view, for the count in its title and its notices (./tell.svelte.ts). */
const ANNOUNCE_BEHIND_MS = 15 * 60_000;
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
		return together(...lists);
	});

	unread = $derived(unread(this.notes, seen.at));

	/** Whether a notification is new: dated after the list was last looked at. */
	isNew(note: Note): boolean {
		return isNewSince(note, this.lastSeen);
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

	/** Start reading announcements, and marking what is looked at. Once per page load. */
	start() {
		if (this.#started || typeof window === 'undefined') return;
		this.#started = true;
		document.addEventListener('visibilitychange', this.#wake);
		void this.#announce();
		$effect.root(() => {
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
}

export const notifications = new Notifications();
