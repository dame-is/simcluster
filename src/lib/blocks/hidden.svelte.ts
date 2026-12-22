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
 * does no harm a block guards against. The rooms stay shut meanwhile, for
 * a few seconds at most, so that people don't turn up in them one by one
 * (`ready` in src/lib/atproto/rooms.svelte.ts).
 *
 * All of this is kept in the browser until the member signs out, beside
 * the rooms it is about (src/lib/atproto/saved.ts), so a visit after the
 * first knows at once who was hidden at the end of the last. The member's
 * own blocks are read again as the page opens, and everyone else's when the
 * round they were last read in is due to come again, as if the page had
 * been open all along. So for the few seconds that takes, someone who has
 * blocked the member since the last visit can still be seen.
 *
 * The member's own can be hundreds of blocks, a request for each hundred,
 * from every browser they have open. So before any of it, their server is
 * asked which commit their repo is at (`com.atproto.sync.getLatestCommit`),
 * one request, and when that is the one everything was last read at,
 * nothing in it has changed and nothing more is asked.
 *
 * While the member's own server is running low on what it takes
 * (src/lib/atproto/limits.ts), a round leaves it be, and what was read
 * from it before stands until a later one.
 */

import type { OAuthSession } from '@atproto/oauth-client-browser';
import { SvelteMap, SvelteSet } from 'svelte/reactivity';
import { account } from '#lib/atproto/account.svelte.ts';
import { GRAPH, GROUP, MUTE_METHODS } from '#lib/atproto/config.ts';
import { LANES } from '#lib/atproto/lanes.ts';
import { limits } from '#lib/atproto/limits.ts';
import { readThing, writeThing } from '#lib/atproto/saved.ts';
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
/** How long what is read is gathered before it is kept. */
const KEEP_MS = 2_000;
/** What it is kept under. */
const KEPT_AS = 'blocks';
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

/** What the browser keeps between visits: everything read, and when. */
type Kept = {
	v: 1;
	mine: string[] | null;
	myLists: string[];
	follows: string[] | null;
	theirs: [string, Theirs | 'failed'][];
	members: [string, string[]][];
	complete: string[];
	muted: string[];
	muteLists: string[];
	quickAt: number;
	fullAt: number;
	/** The commit the member's own repo was at when all of theirs was last read. Not in what was kept before 22 December 2026. */
	mineRev?: string | null;
};

const unique = (list: readonly string[]) => [...new Set(list)];

/** A page of one collection in someone's repo, from their own server, signed out. */
const records = (pds: string, repo: string, collection: string) => (cursor: string | null) =>
	remote(pds, 'com.atproto.repo.listRecords', {
		query: { repo, collection, limit: PER_PAGE, cursor: cursor ?? undefined },
		signal: AbortSignal.timeout(TIMEOUT_MS)
	});

/** Which commit an account's repo is at, from their own server, or null when it doesn't say. */
const commitOf = (pds: string, did: string): Promise<string | null> =>
	remote<{ rev?: unknown }>(pds, 'com.atproto.sync.getLatestCommit', {
		query: { did },
		signal: AbortSignal.timeout(TIMEOUT_MS)
	}).then(
		(commit) => (typeof commit?.rev === 'string' ? commit.rev : null),
		() => null
	);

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
	/** Whether it is known whom the member blocks: read, with who is on their lists, or it couldn't be. */
	#mineKnown = $state(false);
	/** Lists the member blocks everyone on. */
	#myLists = $state.raw<readonly string[]>([]);
	/** Accounts the member follows; null until read. */
	#follows = $state.raw<ReadonlySet<string> | null>(null);
	/** Whether whom they follow has been read, or couldn't be. */
	#followsKnown = $state(false);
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
	/** The commit the member's own repo was at when all their blocks and follows were last read. */
	#mineRev: string | null = null;
	#quickAt = 0;
	#fullAt = 0;
	#timer: ReturnType<typeof setInterval> | undefined;
	/** Whether what was kept from the last visit has been looked for, so reading can begin. */
	#begun = false;
	/** The round that came due between the last visit and this one: who was kept from then is read again as they turn up. */
	#owed: 'full' | 'quick' | null = null;
	#keepTimer: ReturnType<typeof setTimeout> | undefined;

	constructor() {
		// The tab may not be looked at again before it goes.
		if (typeof document === 'undefined') return;
		document.addEventListener('visibilitychange', () => {
			if (document.visibilityState === 'hidden') this.#keepNow();
		});
	}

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

		for (const writer of writers) {
			if (writer === did || this.#watched.has(writer)) continue;
			this.#watched.add(writer);
			if (this.#begun) this.#meet(writer);
		}
		if (mutes !== this.#wantMutes) {
			this.#wantMutes = mutes;
			if (!mutes) this.mutes = 'off';
			else if (this.#begun) void this.#readMutes(gen);
		}
		if (this.#timer === undefined) {
			this.#timer = setInterval(() => this.#tick(), TICK_MS);
			void this.#begin(did, gen);
		}
	}

	/** Take up what was kept from the last visit, then read what it doesn't have or what is due again. */
	async #begin(did: string, gen: number) {
		const kept = await readThing(did, KEPT_AS);
		if (gen !== this.#gen) return;
		this.#restore(kept);
		this.#begun = true;
		// The member's own are one account's, and what they change elsewhere should show when they come back.
		this.#wantMine(true, gen);
		if (this.#wantMutes) void this.#readMutes(gen);
		if (this.#fullAt) this.#owed = this.#due();
		else this.#fullAt = this.#quickAt = Date.now();
		if (this.#owed === 'full') this.#readLists(gen);
		for (const one of this.#watched) this.#meet(one);
	}

	/**
	 * Read someone's blocks as they are first seen in the rooms this visit:
	 * all of them, unless they were kept from the last, and then only as far
	 * as the round that has come due since asks for, if one has.
	 */
	#meet(did: string) {
		const theirs = this.#theirs.get(did);
		if (!theirs || theirs === 'failed') this.#want(did, true);
		else if (this.#owed) this.#want(did, this.#owed === 'full');
	}

	/** Which round is due, if one is, counting it as begun. */
	#due(): 'full' | 'quick' | null {
		const now = Date.now();
		if (now - this.#fullAt >= FULL_MS) {
			this.#fullAt = this.#quickAt = now;
			return 'full';
		}
		if (now - this.#quickAt >= QUICK_MS) {
			this.#quickAt = now;
			return 'quick';
		}
		return null;
	}

	#restore(raw: unknown) {
		const kept = raw as Kept | null;
		if (kept?.v !== 1) return;
		try {
			const members = kept.members.map(([list, who]) => [list, new Set(who)] as const);
			const theirs = new Map(kept.theirs);
			this.#mine = kept.mine && new Set(kept.mine);
			this.#myLists = kept.myLists;
			this.#follows = kept.follows && new Set(kept.follows);
			this.#mineRev = (kept.mine && kept.follows && kept.mineRev) || null;
			for (const [did, one] of theirs) this.#theirs.set(did, one);
			for (const [list, who] of members) this.#members.set(list, who);
			this.#complete = new Set(kept.complete);
			this.#muted = new Set(kept.muted);
			this.#muteLists = kept.muteLists;
			this.#mineKnown = this.#mine !== null;
			this.#followsKnown = this.#follows !== null;
			// A clock put back would leave the next round far off.
			if (kept.fullAt <= Date.now()) {
				this.#fullAt = kept.fullAt;
				this.#quickAt = kept.quickAt;
			}
		} catch (e) {
			console.warn('Blocks: kept copy', e);
		}
	}

	/** Keep what has been read, in a while: more of it is usually on its way. */
	#keepSoon() {
		this.#keepTimer ??= setTimeout(() => this.#keepNow(), KEEP_MS);
	}

	/** Keep it now, if there is anything new to keep. */
	#keepNow() {
		if (this.#keepTimer === undefined) return;
		clearTimeout(this.#keepTimer);
		this.#keepTimer = undefined;
		const did = this.#for;
		if (!did) return;
		void writeThing(did, KEPT_AS, {
			v: 1,
			mine: this.#mine && [...this.#mine],
			myLists: [...this.#myLists],
			follows: this.#follows && [...this.#follows],
			theirs: [...this.#theirs].map(([who, one]) => [
				who,
				one === 'failed' ? one : { ...one, lists: [...one.lists] }
			]),
			members: [...this.#members].map(([list, who]) => [list, [...who]]),
			complete: [...this.#complete],
			muted: [...this.#muted],
			muteLists: [...this.#muteLists],
			quickAt: this.#quickAt,
			fullAt: this.#fullAt,
			mineRev: this.#mineRev
		} satisfies Kept);
	}

	/** Whether someone is on any of these lists, as far as has been read. */
	#on(lists: readonly string[], who: string): boolean {
		return lists.some((list) => this.#members.get(list)?.has(who));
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
			muted: this.#muted.has(did) || (this.#followsKnown && listed(this.#muteLists))
		};
	}

	/** Whether it is known yet whether there is a block between the member and this account. */
	#known(did: string): boolean {
		return this.#mineKnown && this.#theirs.has(did);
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
		this.#mineKnown = false;
		this.#myLists = [];
		this.#follows = null;
		this.#followsKnown = false;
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
		this.#mineRev = null;
		this.#begun = false;
		this.#owed = null;
		clearInterval(this.#timer);
		this.#timer = undefined;
		clearTimeout(this.#keepTimer);
		this.#keepTimer = undefined;
	}

	#tick() {
		if (!this.#begun) return;
		if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
		const due = this.#due();
		if (due) this.#refresh(due === 'full', this.#gen);
	}

	#refresh(full: boolean, gen: number) {
		// Whoever turns up from here on was not kept from before this.
		this.#owed = null;
		void this.#refreshMine(full, gen);
		for (const did of this.#watched) this.#want(did, full);
		if (full) {
			for (const did of [...this.#theirs.keys()]) {
				if (!this.#watched.has(did)) this.#theirs.delete(did);
			}
			this.#readLists(gen);
		}
	}

	/** What a round reads from the member's own server, if it has room for that. */
	async #refreshMine(full: boolean, gen: number) {
		const server = this.#for && (await serverOf(this.#for));
		if (gen !== this.#gen || (server && !limits.spare(server))) return;
		this.#wantMine(full, gen);
		if (this.#wantMutes) void this.#readMutes(gen);
	}

	/** Read who is on each list again, and forget the lists nobody's blocks or mutes name any more. */
	#readLists(gen: number) {
		for (const list of [...this.#members.keys()]) {
			if (this.#inUse(list)) void this.#list(list, gen, true);
			else {
				this.#members.delete(list);
				this.#complete.delete(list);
			}
		}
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
	 * otherwise the first, which adds new ones to what was read. Neither
	 * when their repo hasn't changed since all of it was read.
	 *
	 * Everyone in the rooms waits on this, so whom they follow, which can be
	 * thousands, is waited for only where it matters: when the member blocks
	 * with a list, since a list doesn't count against someone they follow.
	 */
	async #readMine(full: boolean, gen: number) {
		const me = this.#for;
		if (!me) return;
		const quick = !full && this.#mine !== null;
		const max = quick ? 1 : MAX_PAGES;
		const pds = await serverOf(me);
		const rev = pds && (await commitOf(pds, me));
		if (gen !== this.#gen) return;
		if (rev && rev === this.#mineRev) {
			// Only a list that couldn't be read before is still to be asked for.
			await Promise.all(this.#myLists.map((list) => this.#list(list, gen)));
			return;
		}
		let read = false;
		let followed = false;
		const all = (collection: string, read: typeof blockPage) =>
			pds
				? readAll(records(pds, me, collection), read, undefined, max)
				: Promise.reject(new Error('No server found'));
		const following = all(GRAPH.follow, followPage).then(
			(follows) => {
				if (gen !== this.#gen) return;
				this.#follows = new Set(quick ? [...(this.#follows ?? []), ...follows] : follows);
				this.#followsKnown = true;
				followed = true;
				this.#keepSoon();
			},
			(e) => {
				if (gen !== this.#gen) return;
				console.warn('Follows', me, e);
				// What was read before stands; with nothing read, a list counts against everyone on it.
				this.#followsKnown = true;
			}
		);
		try {
			const [blocks, lists] = await Promise.all([
				all(GRAPH.block, blockPage),
				all(LIST_BLOCK, listBlockPage)
			]);
			if (gen !== this.#gen) return;
			const next = unique(quick ? [...this.#myLists, ...lists] : lists);
			if (next.length) await following;
			if (gen !== this.#gen) return;
			this.#mine = new Set(quick ? [...this.#mine!, ...blocks] : blocks);
			this.#myLists = next;
			await Promise.all(next.map((list) => this.#list(list, gen)));
			if (gen !== this.#gen) return;
			read = true;
			this.#keepSoon();
		} catch (e) {
			if (gen !== this.#gen) return;
			console.warn('Blocks', me, e);
		}
		// Read, or it couldn't be: what was read before stands, and with nothing read, nobody is blocked.
		this.#mineKnown = true;
		await following;
		if (gen !== this.#gen || quick || !read || !followed) return;
		// Asked for before the rest, so a change made while it was being read is read next time.
		this.#mineRev = rev;
		this.#keepSoon();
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
			const [blocks, lists] = await Promise.all([
				readAll(records(pds, did, GRAPH.block), blockPage, (found) => found.includes(me), max),
				readAll(records(pds, did, LIST_BLOCK), listBlockPage, undefined, max)
			]);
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
			this.#keepSoon();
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
			this.#keepSoon();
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
