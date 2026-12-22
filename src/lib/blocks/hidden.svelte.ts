/**
 * Who is hidden from the signed-in member in the rooms, and why: by their
 * Bluesky blocks, which always count both ways, and by their mutes, if they
 * choose (src/lib/settings). hidden.ts decides; this reads what it decides
 * from.
 *
 * None of it asks Bluesky about anyone in the rooms, since that would tell
 * Bluesky's AppView who is in a members-only group (the reason members'
 * faces are read from their own servers, src/lib/atproto/faces.ts):
 *
 * - Blocks are public records in each account's own repo. The member's are
 *   read from their own server, and those of everyone who has written in
 *   the rooms from each one's own server, signed out
 *   (`com.atproto.repo.listRecords`), as their faces are.
 * - A block can also be a moderation list someone subscribes to (an
 *   `app.bsky.graph.listblock` record, read the same way). Who is on a list
 *   is read from Bluesky's public AppView (`app.bsky.graph.getList`), signed
 *   out: Bluesky learns that a list is being read, not by which account.
 * - Mutes are private, so they are read as the member, through their own
 *   server: whom they mute (`app.bsky.graph.getMutes`) and which lists they
 *   mute (`app.bsky.graph.getListMutes`). Both are about the member alone.
 *   That happens only while they want people they mute hidden and have
 *   allowed it (MUTE_SCOPES).
 * - A list blocks or mutes nobody its subscriber follows (hidden.ts), so
 *   follows are read too, as blocks are, from each account's own server:
 *   all of the member's, and someone else's only when one of their lists
 *   has the member on it, until the member is found among them.
 *
 * Every three minutes, while the page is looked at, the first page of each
 * account's blocks (and of those follows) is read again, which is where
 * Bluesky's servers list the newest, and whom the member mutes. Every
 * twenty, all of it is, and who is on each list: that is how an unblock,
 * or an unfollow, is heard of. A block or follow made here, from someone's
 * page in the Directory, holds at once.
 *
 * Until it is known whether someone blocks the member, or is blocked by
 * them, what they wrote is hidden: a moment's wait is better than showing,
 * even briefly, someone who blocks the member. If their server doesn't
 * answer they are shown, and asked about again at the next round. A mute
 * not read yet doesn't hide anyone: seeing someone you muted for a moment
 * does no harm a block guards against.
 */

import type { OAuthSession } from '@atproto/oauth-client-browser';
import { SvelteMap, SvelteSet } from 'svelte/reactivity';
import { account } from '#lib/atproto/account.svelte.ts';
import { GRAPH, GROUP, MUTE_METHODS } from '#lib/atproto/config.ts';
import { serverOf } from '#lib/atproto/servers.ts';
import { missingScope, remote, XrpcError } from '#lib/atproto/xrpc.ts';
import { ask } from '#lib/feed/appview.ts';
import { relations } from '#lib/relations/relations.svelte.ts';
import { settings } from '#lib/settings/settings.svelte.ts';
import {
	blockPage,
	followPage,
	sightOf,
	listBlockPage,
	MAX_PAGES,
	memberPage,
	muteListPage,
	mutePage,
	readAll,
	whyHidden,
	type Sight,
	type Standing,
	type Veil,
	type Why
} from './hidden.ts';

const LIST_BLOCK = 'app.bsky.graph.listblock';
const GET_LIST = 'app.bsky.graph.getList';
/** How often the newest blocks, and mutes, are read again. */
const QUICK_MS = 3 * 60_000;
/** How often everything is read again: every block, and who is on each list. */
const FULL_MS = 20 * 60_000;
/** How often to look whether either is due. */
const TICK_MS = 30_000;
/** How many accounts' servers are read at once. */
const LANES = 4;
const PER_PAGE = 100;
const TIMEOUT_MS = 10_000;
/**
 * How long to wait, while it isn't known yet whether the sign-in may read
 * whom they mute, before trying: long enough for what it was granted to be
 * read, so a sign-in without it doesn't ask and wait to be told no.
 */
const SETTLE_MS = 1500;

/**
 * How reading whom the member mutes is going. `off`: it isn't wanted, or
 * isn't allowed. `reading`, `read`, and `error` when the last try failed
 * (their server may not pass requests on to Bluesky), which is tried again
 * at the next round.
 */
export type MuteStatus = 'off' | 'reading' | 'read' | 'error';

/**
 * One account's blocks, as far as they concern the member: a block of them,
 * the lists they block with, and whether they follow the member, which is
 * read only once one of those lists has the member on it (undefined until).
 */
type Theirs = { direct: boolean; lists: readonly string[]; followsMe?: boolean };

const unique = (list: readonly string[]) => [...new Set(list)];

/** A page of one collection in someone's repo, from their own server, signed out. */
const records = (pds: string, repo: string, collection: string) => (cursor: string | null) =>
	remote(pds, 'com.atproto.repo.listRecords', {
		query: { repo, collection, limit: PER_PAGE, cursor: cursor ?? undefined },
		signal: AbortSignal.timeout(TIMEOUT_MS)
	});

class Hidden {
	/** Whose these are: the member signed in when they were read. */
	#for: string | null = null;
	/** Counts sign-ins, so a read for someone signed in before lands nowhere. */
	#gen = 0;
	#session: OAuthSession | null = null;
	/** Everyone who has written in the rooms, but the member. */
	#watched = new SvelteSet<string>();

	/** Accounts the member blocks directly; null until read. */
	#mine = $state.raw<ReadonlySet<string> | null>(null);
	/** Whether reading the member's blocks failed before anything was read. */
	#mineFailed = $state(false);
	/** Lists the member blocks everyone on. */
	#myLists = $state.raw<readonly string[]>([]);
	/** Accounts the member follows; null until read, with their blocks. */
	#follows = $state.raw<ReadonlySet<string> | null>(null);
	/** Each account's blocks, or 'failed' when their server couldn't be read at all. */
	#theirs = new SvelteMap<string, Theirs | 'failed'>();
	/** Who is on each list read. */
	#members = new SvelteMap<string, ReadonlySet<string>>();
	/** Lists read to the end (or to MAX_PAGES), not only until the member was found on them. */
	#complete = new Set<string>();
	#listReads = new Map<string, Promise<void>>();

	/** Whom the member mutes, and the lists they mute everyone on. */
	#muted = $state.raw<ReadonlySet<string>>(new Set());
	#muteLists = $state.raw<readonly string[]>([]);
	#wantMutes = false;
	#mutesBusy = false;
	mutes = $state<MuteStatus>('off');

	#queue: { did: string; full: boolean }[] = [];
	/** Accounts whose servers are being read now. */
	#flying = new Set<string>();
	/** Accounts to read in full once the read under way, a quick one, is done. */
	#again = new Set<string>();
	#mineReading = false;
	#mineAgain = false;
	#quickAt = 0;
	#fullAt = 0;
	#timer: ReturnType<typeof setInterval> | undefined;

	/**
	 * Keep an eye on these accounts for whoever is signed in, and read whom
	 * they mute when `mutes`: they want people they mute hidden, and haven't
	 * been refused the permission for it. Called whenever any of that changes.
	 */
	keep(session: OAuthSession | null, writers: readonly string[], mutes: boolean) {
		const did = session?.did ?? null;
		if (did !== this.#for) this.#reset(did);
		this.#session = session;
		if (!session || !did) return;
		const gen = this.#gen;

		if (!this.#fullAt) {
			this.#fullAt = this.#quickAt = Date.now();
			this.#wantMine(true, gen);
		}
		for (const writer of writers) {
			if (writer === did || this.#watched.has(writer)) continue;
			this.#watched.add(writer);
			this.#want(writer, true);
		}
		if (mutes !== this.#wantMutes) {
			this.#wantMutes = mutes;
			if (mutes) void this.#readMutes(gen);
			else this.mutes = 'off';
		}
		this.#timer ??= setInterval(() => this.#tick(), TICK_MS);
	}

	/** Whether someone is on any of these lists, as far as has been read. */
	#on(lists: readonly string[], who: string): boolean {
		return lists.some((list) => this.#members.get(list)?.has(who));
	}

	/** Whether the member's own blocks and follows have been read, or couldn't be. */
	get #mineRead(): boolean {
		return this.#mine !== null || this.#mineFailed;
	}

	/**
	 * How the member stands with an account, as far as has been read. A list
	 * counts only against someone its subscriber doesn't follow (hidden.ts).
	 */
	#standing(did: string): Standing {
		const me = this.#for;
		const theirs = this.#theirs.get(did);
		const follows = relations.followedHere(did) ?? !!this.#follows?.has(did);
		const listed = (lists: readonly string[]) => !follows && this.#on(lists, did);
		return {
			blocking: (relations.blockedHere(did) ?? !!this.#mine?.has(did)) || listed(this.#myLists),
			blockedBy:
				!!me &&
				!!theirs &&
				theirs !== 'failed' &&
				(theirs.direct || (!theirs.followsMe && this.#on(theirs.lists, me))),
			// A mute list waits for the member's follows, so nobody they follow is muted for a moment.
			muted: this.#muted.has(did) || (this.#mineRead && listed(this.#muteLists))
		};
	}

	/** Whether it is known yet whether there is a block between the member and this account. */
	#known(did: string): boolean {
		return this.#mineRead && this.#theirs.has(did);
	}

	/**
	 * Why someone is hidden from the member, or null. Null for the member
	 * themselves, and while nobody is signed in.
	 */
	why(did: string): Why | null {
		const me = account.did;
		if (!me || did === me || me !== this.#for) return null;
		return whyHidden(this.#standing(did), settings.mutes === 'hide');
	}

	/**
	 * How much of someone the member sees in the rooms: everything (null), a
	 * stub for a block either way or a mute they chose to hide, or nothing
	 * yet (`wait`) while it isn't known whether there is a block. Anyone but
	 * the member is `wait` until this has been told who is signed in.
	 */
	sight(did: string): Sight {
		const me = account.did;
		if (!me || did === GROUP.did || did === me) return null;
		if (me !== this.#for) return 'wait';
		return sightOf(me, did, this.#standing(did), this.#known(did), settings.mutes === 'hide');
	}

	/** Stubs of muted people's posts the member chose to show, this visit, by the post's id. */
	#shown = new SvelteSet<string>();

	/** Whether the member chose to show this muted post. */
	shown(id: string): boolean {
		return this.#shown.has(id);
	}

	/** Show these muted posts, for the rest of the visit. */
	show(ids: readonly string[]) {
		for (const id of ids) this.#shown.add(id);
	}

	/** Why a post stands as a stub now, or null when it is shown: not hidden, or a mute the member chose to show. */
	veilOf(item: { id: string; veil?: Veil }): Veil | null {
		if (!item.veil) return null;
		return item.veil === 'mute' && this.#shown.has(item.id) ? null : item.veil;
	}

	/** Everyone in the rooms hidden from the member now, and why, in no order. */
	get list(): { did: string; why: Why }[] {
		const out: { did: string; why: Why }[] = [];
		for (const did of this.#watched) {
			const why = this.why(did);
			if (why) out.push({ did, why });
		}
		return out;
	}

	/** How many accounts in the rooms it isn't known yet whether there is a block with. */
	get pending(): number {
		let n = 0;
		for (const did of this.#watched) if (!this.#known(did)) n++;
		return n;
	}

	#reset(did: string | null) {
		this.#gen++;
		this.#for = did;
		this.#session = null;
		this.#watched.clear();
		this.#shown.clear();
		this.#mine = null;
		this.#mineFailed = false;
		this.#myLists = [];
		this.#follows = null;
		this.#theirs.clear();
		this.#members.clear();
		this.#complete.clear();
		this.#listReads.clear();
		this.#muted = new Set();
		this.#muteLists = [];
		this.#wantMutes = false;
		this.#mutesBusy = false;
		this.mutes = 'off';
		this.#queue = [];
		this.#flying.clear();
		this.#again.clear();
		this.#mineReading = this.#mineAgain = false;
		this.#quickAt = this.#fullAt = 0;
		clearInterval(this.#timer);
		this.#timer = undefined;
	}

	#tick() {
		if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
		const gen = this.#gen;
		const now = Date.now();
		if (now - this.#fullAt >= FULL_MS) {
			this.#fullAt = this.#quickAt = now;
			this.#refresh(true, gen);
		} else if (now - this.#quickAt >= QUICK_MS) {
			this.#quickAt = now;
			this.#refresh(false, gen);
		}
	}

	#refresh(full: boolean, gen: number) {
		this.#wantMine(full, gen);
		for (const did of this.#watched) this.#want(did, full);
		if (full) {
			for (const list of [...this.#members.keys()]) {
				if (this.#inUse(list)) void this.#list(list, gen, true);
				else {
					this.#members.delete(list);
					this.#complete.delete(list);
				}
			}
		}
		if (this.#wantMutes) void this.#readMutes(gen);
	}

	/** Whether anyone's blocks, or the member's mutes, name this list. */
	#inUse(list: string): boolean {
		if (this.#myLists.includes(list) || this.#muteLists.includes(list)) return true;
		for (const theirs of this.#theirs.values()) {
			if (theirs !== 'failed' && theirs.lists.includes(list)) return true;
		}
		return false;
	}

	/** Whether everyone on a list is wanted, or only whether the member is. */
	#needsAll(list: string): boolean {
		return this.#myLists.includes(list) || this.#muteLists.includes(list);
	}

	/** Read an account's blocks, unless that is under way; a full read asked for meanwhile follows it. */
	#want(did: string, full: boolean) {
		const waiting = this.#queue.find((one) => one.did === did);
		if (waiting) {
			waiting.full ||= full;
			return;
		}
		if (this.#flying.has(did)) {
			if (full) this.#again.add(did);
			return;
		}
		this.#queue.push({ did, full });
		this.#pump();
	}

	#pump() {
		const gen = this.#gen;
		while (this.#flying.size < LANES && this.#queue.length) {
			const { did, full } = this.#queue.shift()!;
			this.#flying.add(did);
			void this.#readTheirs(did, full, gen).finally(() => {
				if (gen !== this.#gen) return;
				this.#flying.delete(did);
				if (this.#again.delete(did)) this.#want(did, true);
				this.#pump();
			});
		}
	}

	/** Read the member's own blocks, unless that is under way; a full read asked for meanwhile follows it. */
	#wantMine(full: boolean, gen: number) {
		if (this.#mineReading) {
			this.#mineAgain ||= full;
			return;
		}
		this.#mineReading = true;
		void this.#readMine(full, gen).finally(() => {
			if (gen !== this.#gen) return;
			this.#mineReading = false;
			if (this.#mineAgain) {
				this.#mineAgain = false;
				this.#wantMine(true, gen);
			}
		});
	}

	/**
	 * The member's own blocks, and whom they follow, from their own server.
	 * `full`: every page, which also hears of an unblock or unfollow;
	 * otherwise the first, which adds new ones to what was read.
	 */
	async #readMine(full: boolean, gen: number) {
		const me = this.#for;
		if (!me) return;
		const quick = !full && this.#mine !== null;
		const max = quick ? 1 : MAX_PAGES;
		try {
			const pds = await serverOf(me);
			if (!pds) throw new Error('No server found');
			const blocks = await readAll(records(pds, me, GRAPH.block), blockPage, undefined, max);
			const lists = await readAll(records(pds, me, LIST_BLOCK), listBlockPage, undefined, max);
			const follows = await readAll(records(pds, me, GRAPH.follow), followPage, undefined, max);
			if (gen !== this.#gen) return;
			this.#follows = new Set(quick ? [...(this.#follows ?? []), ...follows] : follows);
			this.#mine = new Set(quick ? [...this.#mine!, ...blocks] : blocks);
			this.#myLists = unique(quick ? [...this.#myLists, ...lists] : lists);
			this.#mineFailed = false;
			await Promise.all(this.#myLists.map((list) => this.#list(list, gen)));
		} catch (e) {
			if (gen !== this.#gen) return;
			console.warn('Blocks', me, e);
			if (this.#mine === null) this.#mineFailed = true;
		}
	}

	/**
	 * Whether someone blocks the member, from their own server: directly, or
	 * with a list the member is on, which is read before the answer is given,
	 * so they aren't shown in between. So is whether they follow the member,
	 * when a list of theirs has the member on it, since then it doesn't count.
	 */
	async #readTheirs(did: string, full: boolean, gen: number) {
		const me = this.#for;
		if (!me) return;
		const before = this.#theirs.get(did);
		const quick = !full && !!before && before !== 'failed';
		const max = quick ? 1 : MAX_PAGES;
		try {
			const pds = await serverOf(did);
			if (!pds) throw new Error('No server found');
			const blocks = await readAll(
				records(pds, did, GRAPH.block),
				blockPage,
				(found) => found.includes(me),
				max
			);
			const lists = await readAll(records(pds, did, LIST_BLOCK), listBlockPage, undefined, max);
			if (gen !== this.#gen) return;
			const kept = quick ? (before as Theirs) : null;
			const next: Theirs = {
				direct: blocks.includes(me) || !!kept?.direct,
				lists: unique([...(kept?.lists ?? []), ...lists]),
				followsMe: kept?.followsMe
			};
			await Promise.all(next.lists.map((list) => this.#list(list, gen)));
			if (gen !== this.#gen) return;
			if (this.#on(next.lists, me)) {
				// Once known, a quick read looks only for a new follow, among their newest.
				const looked = quick && next.followsMe !== undefined;
				const follows = await readAll(
					records(pds, did, GRAPH.follow),
					followPage,
					(found) => found.includes(me),
					looked ? 1 : MAX_PAGES
				);
				if (gen !== this.#gen) return;
				next.followsMe = follows.includes(me) || (looked && !!next.followsMe);
			}
			this.#theirs.set(did, next);
		} catch (e) {
			if (gen !== this.#gen) return;
			console.warn('Blocks', did, e);
			// What was read before stands; with nothing read, they are shown.
			if (!before) this.#theirs.set(did, 'failed');
		}
	}

	/** Read who is on a list, unless that is known already. `again`: read it anyway. */
	#list(list: string, gen: number, again = false): Promise<void> {
		const reading = this.#listReads.get(list);
		if (reading) return reading;
		const all = this.#needsAll(list);
		if (!again && (this.#complete.has(list) || (!all && this.#members.has(list)))) {
			return Promise.resolve();
		}
		const read = this.#readList(list, all, gen).finally(() => {
			if (gen === this.#gen) this.#listReads.delete(list);
		});
		this.#listReads.set(list, read);
		return read;
	}

	async #readList(list: string, all: boolean, gen: number) {
		const me = this.#for;
		try {
			const members = await readAll(
				(cursor) =>
					ask(
						null,
						GET_LIST,
						{ list, limit: PER_PAGE, ...(cursor ? { cursor } : {}) },
						AbortSignal.timeout(TIMEOUT_MS)
					),
				memberPage,
				// For someone else's list, all that matters is whether the member is on it.
				all ? undefined : (found) => !!me && found.includes(me)
			);
			if (gen !== this.#gen) return;
			this.#members.set(list, new Set(members));
			if (all || !members.includes(me ?? '')) this.#complete.add(list);
			else this.#complete.delete(list);
		} catch (e) {
			if (gen !== this.#gen) return;
			// A list that is gone blocks and mutes nobody. Anything else is tried again next round.
			if (e instanceof XrpcError && e.status === 400) {
				this.#members.set(list, new Set());
				this.#complete.add(list);
			} else {
				console.warn('Blocks: list', list, e);
			}
		}
	}

	/** Whom the member mutes, and which lists, read as them through their own server. */
	async #readMutes(gen: number) {
		const session = this.#session;
		if (!session || this.#mutesBusy) return;
		this.#mutesBusy = true;
		if (this.mutes !== 'read') this.mutes = 'reading';
		try {
			if (account.readingMutes === 'unknown') {
				await new Promise((done) => setTimeout(done, SETTLE_MS));
				if (gen !== this.#gen) return;
				// Read afresh: what was granted may have been read while this waited.
				if (allowed() === 'no' || !this.#wantMutes) return;
			}
			const pages = (nsid: string) => (cursor: string | null) =>
				ask(
					{ session },
					nsid,
					{ limit: PER_PAGE, ...(cursor ? { cursor } : {}) },
					AbortSignal.timeout(TIMEOUT_MS)
				);
			const accounts = await readAll(pages(MUTE_METHODS.accounts), mutePage);
			const lists = await readAll(pages(MUTE_METHODS.lists), muteListPage);
			if (gen !== this.#gen || !this.#wantMutes) return;
			this.#muted = new Set(accounts);
			this.#muteLists = unique(lists);
			await Promise.all(this.#muteLists.map((list) => this.#list(list, gen)));
			if (gen !== this.#gen) return;
			this.mutes = 'read';
		} catch (e) {
			if (gen !== this.#gen) return;
			console.warn('Mutes', e);
			// Not allowed after all: Blocks and mutes, under Settings, now says so, and offers to allow it.
			if (e instanceof XrpcError && missingScope(e.error)) account.cannotReadMutes();
			this.mutes = 'error';
		} finally {
			if (gen === this.#gen) {
				this.#mutesBusy = false;
				if (!this.#wantMutes || allowed() === 'no') this.mutes = 'off';
			}
		}
	}
}

/** Whether the sign-in may read whom the person mutes, as it stands now. */
const allowed = () => account.readingMutes;

export const hidden = new Hidden();
