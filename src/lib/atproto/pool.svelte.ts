/**
 * One of the group's spaces that another app made and that opens in a room
 * of its own: the redth.at community (src/lib/redthat), the Photos room's
 * Grain pool (src/lib/photos) and the Rainshare board (src/lib/rainshare).
 * Each builds on this, which reads the space the way the rooms' is read
 * (./rooms.svelte.ts): the group's host keeps the list of who has written
 * and decides who may read, each member's records are in their own repo on
 * their own server, and this asks the host now and then which repos have
 * changed and pulls those (./copy.ts). It opens on what this browser kept
 * from the last visit, when it has that, and otherwise on what the host has
 * of the whole space (./whole.ts), and whole (./opening.svelte.ts).
 *
 * What each space's records mean, and writing them, is each one's own. The
 * group's labels are the same in all of them, so writing those is here.
 */

import type { OAuthSession } from '@atproto/oauth-client-browser';
import { SpaceClient } from '@atproto/lex-space';
import { l } from '@atproto/lex-schema';
import { clock } from '#lib/data/clock.svelte.ts';
import { keyOf, parseIn } from './addresses.ts';
import { GROUP, LABEL } from './config.ts';
import { SpaceCopy, type Copied } from './copy.ts';
import { Opening, type OpeningOptions } from './opening.svelte.ts';
import { labelsOf } from './labels.ts';
import { didResolver } from './resolver.ts';
import { warmServers } from './servers.ts';
import { readWhole } from './whole.ts';
import { missingScope, notAllowed, refusalOf as codeOf } from './xrpc.ts';

export { codeOf };

/**
 * `opening`: the first read. `live`: reading and writing. `missing`: the
 * group has no such space, or does not let this member read it. `denied`:
 * this sign-in may not use it, or the space doesn't let this site in.
 * `error`: the last read failed; it is tried again.
 */
export type PoolStatus = 'opening' | 'live' | 'missing' | 'denied' | 'error';

const EVERY_MS = 20_000;
/** How long a label written from here is kept over what a pull says. */
const PENDING_MS = 40_000;
const BACKOFF_MS = 90_000;

/** The space's collections are left out: each room checks its records when they are read. */
const schemaOf = (type: `${string}.${string}.${string}`) => l.space('literal:self', type, []);
type Space = SpaceClient<ReturnType<typeof schemaOf>>;
export type AnyRecord = Parameters<SpaceClient['createRecord']>[0];

export type PoolOptions = OpeningOptions & {
	/** The kind of space it is, and its address. */
	type: `${string}.${string}.${string}`;
	uri: `at:space/did:${string}:${string}/${string}.${string}.${string}/${string}`;
	/** The kinds of record the room reads, for asking the group's host for them (./whole.ts). */
	collections: readonly string[];
	/** What to call it in the console. */
	name: string;
	/** What to say when it could not be read. */
	unread: string;
	/** What to say, if anything, when the space doesn't let this site in, or the sign-in doesn't allow it. */
	refused?: { app: string; signIn: string };
	/** A repo that is not one of the people in the space: the group's own, where that only holds its labels. */
	not?: string;
};

export abstract class Pool {
	status = $state<PoolStatus>('opening');
	error = $state<string | null>(null);
	/** Why, when `denied`: the space doesn't let this site in, or the sign-in doesn't allow it. */
	denied = $state<'app' | 'sign-in' | null>(null);
	/** Everyone who has written in it, for the blocks and mutes the site reads (src/lib/blocks). */
	writers = $state.raw<string[]>([]);
	/** Whoever the host says has, before what they wrote has been read: their blocks are read meanwhile. */
	expected = $state.raw<string[]>([]);
	readonly did: string;

	protected readonly session: OAuthSession;
	protected readonly space: Space;
	/** Every record read, and what the member has just written over it. */
	protected readonly recs: Map<string, Copied>;
	protected readonly opening: Opening;
	protected closed = false;

	/** The group's labels written from here and not yet pulled back: kept over what a pull says until then. */
	#pending = new Map<string, Copied | null>();
	#copy: SpaceCopy;
	#options: PoolOptions;
	#running = false;
	#failures = 0;
	#timer: ReturnType<typeof setTimeout> | undefined;

	constructor(session: OAuthSession, options: PoolOptions) {
		this.did = session.did;
		this.session = session;
		this.#options = options;
		this.opening = new Opening({ ...options, coming: (did) => this.#copy.partly(did) });
		const agent = {
			did: session.did,
			fetchHandler: (path: `/${string}`, init: RequestInit) => session.fetchHandler(path, init)
		};
		this.space = SpaceClient.openSpace(schemaOf(options.type), options.uri, {
			agent,
			didResolver
		});
		this.#copy = new SpaceCopy(this.space, {
			space: options.uri,
			did: this.did,
			name: options.name,
			changed: (repo) => {
				if (repo === GROUP.did) this.#reapply();
				this.opening.changed();
			},
			missed: () => this.opening.changed()
		});
		this.recs = this.#copy.recs;
	}

	/** The group's labels in this space that still stand, as the rooms have theirs. */
	labels = $derived.by(() => {
		this.opening.watch();
		return labelsOf(this.recs.values(), clock.now);
	});

	/**
	 * The record at an address in this space, even if the group has hidden
	 * it, for the back room. Nobody has checked what it says.
	 */
	peek(uri: string): Copied | null {
		this.opening.watch();
		const at = parseIn(this.#options.uri, uri);
		return (at && this.recs.get(keyOf(at.repo, at.collection, at.rkey))) ?? null;
	}

	/** Begin reading. Each space does this at the end of its own constructor, once all of it is there. */
	protected async start() {
		document.addEventListener('visibilitychange', this.#onVisibility);
		// The host is asked who has written at once, and its answer waits for this to be done: it
		// takes the host a few trips to say, and what was kept is a while being read and drawn.
		this.#running = true;
		this.#copy.ask();
		const kept = await this.#copy.restore();
		this.#running = false;
		if (this.closed) return;
		if (kept) {
			this.noteWriters();
			this.opening.from(() => this.#others(this.writers));
		} else {
			void this.#fromHost();
		}
		await this.#sync();
	}

	/**
	 * Open on what the group's host has of the space, if it says all of it
	 * before every member's own server has (./whole.ts): the page counts and
	 * orders what is in it, so the newest alone won't do. After that it is
	 * for whoever's own server did not answer in time.
	 */
	async #fromHost() {
		const { uri, collections } = this.#options;
		await this.#copy.lay(
			(signal, got) => readWhole(this.session, uri, collections, signal, got),
			(short) => {
				const first = this.status === 'opening';
				if (first && short.size) return;
				this.#reapply();
				this.noteWriters();
				if (first) this.opening.from(() => this.#others(this.writers));
				else this.opening.changed();
			}
		);
	}

	/** Put back what the group has just written, over a pull that hadn't got it yet. */
	#reapply() {
		for (const [key, rec] of this.#pending) this.#put(key, rec);
	}

	#put(key: string, rec: Copied | null) {
		if (rec) this.recs.set(key, rec);
		else this.recs.delete(key);
	}

	/**
	 * Write one of the group's labels in the space (`record`), or delete it
	 * (null), as the group: shown at once, and kept until a pull has it. If it
	 * fails, what was there before comes back and the failure is passed on.
	 * `send` makes the request, as the group (./moderation.svelte.ts).
	 */
	async asGroup(
		rkey: string,
		record: Record<string, unknown> | null,
		send: () => Promise<unknown>
	) {
		const key = keyOf(GROUP.did, LABEL, rkey);
		const before = this.recs.get(key) ?? null;
		const rec = record && { repo: GROUP.did, collection: LABEL, rkey, value: record, cid: '' };
		this.#pending.set(key, rec);
		this.#put(key, rec);
		this.opening.show();
		try {
			await send();
			this.refresh();
			// By then a pull has had it back from the group's repo, and it needn't be held over one.
			setTimeout(() => {
				if (this.#pending.get(key) === rec) this.#pending.delete(key);
			}, PENDING_MS);
		} catch (e) {
			if (this.#pending.get(key) === rec) this.#pending.delete(key);
			this.#put(key, before);
			this.opening.show();
			throw e;
		}
	}

	/**
	 * How the room stands, for its page: `status`, but `opening` until there
	 * is something whole to show, and `live` as soon as there is, though it
	 * be from the last visit.
	 */
	get showing(): PoolStatus {
		if (this.status !== 'opening' && this.status !== 'live') return this.status;
		return this.opening.ready ? 'live' : 'opening';
	}

	/** How far the first read of all has got, while there is nothing to show yet (./opening.svelte.ts). */
	get progress() {
		return this.opening.progress;
	}

	/** Whether the room is showing as it was on the last visit, while what has changed since is read. */
	get catchingUp(): boolean {
		return this.status === 'opening' && this.opening.ready;
	}

	/** With the room open, how many members' records are not showing yet and may still come (./opening.svelte.ts). */
	get awaited(): number {
		return this.opening.ready ? this.opening.awaited.length : 0;
	}

	close() {
		this.closed = true;
		this.#copy.close();
		this.opening.close();
		clearTimeout(this.#timer);
		document.removeEventListener('visibilitychange', this.#onVisibility);
	}

	/** Look again soon: after writing, or when asked to. */
	refresh() {
		this.#schedule(300);
	}

	dismiss() {
		this.error = null;
	}

	#onVisibility = () => {
		if (document.visibilityState === 'visible') {
			this.#schedule(0);
		} else {
			clearTimeout(this.#timer);
			// The tab may not be looked at again before it goes.
			void this.#copy.keep();
		}
	};

	#schedule(ms?: number) {
		clearTimeout(this.#timer);
		if (this.closed || document.visibilityState === 'hidden') return;
		const wait =
			ms ?? (this.#failures ? Math.min(BACKOFF_MS, EVERY_MS * 2 ** this.#failures) : EVERY_MS);
		this.#timer = setTimeout(() => void this.#sync(), wait);
	}

	async #sync() {
		if (this.#running || this.closed) return;
		this.#running = true;
		const { name, refused, unread } = this.#options;
		try {
			await this.#copy.round({
				listed: (repos) => {
					const who = repos.map(({ repo }) => repo).filter((repo) => repo !== this.#options.not);
					if (this.status === 'opening') this.expected = who;
					// Where their servers are is asked of the directory for all of them at once.
					void warmServers(repos.map(({ repo }) => repo));
					this.opening.begin(repos.length, this.#others(who));
				},
				tried: () => this.opening.step()
			});
			if (this.closed) return;
			this.noteWriters();
			this.opening.together();
			this.opening.deal(this.#others(this.writers));
			this.status = 'live';
			this.error = null;
			this.#failures = 0;
		} catch (e) {
			if (this.closed) return;
			console.warn(name, e);
			this.opening.together();
			const { error, status } = codeOf(e);
			if (error === 'SpaceNotFound' || error === 'SpaceDeleted' || notAllowed(error)) {
				this.status = 'missing';
				this.#shut();
				return;
			}
			if (error === 'AppNotAuthorized' || missingScope(error) || status === 403) {
				this.denied = error === 'AppNotAuthorized' ? 'app' : 'sign-in';
				this.status = 'denied';
				if (refused) this.error = this.denied === 'app' ? refused.app : refused.signIn;
				this.#shut();
				return;
			}
			this.#failures++;
			if (this.status !== 'live') {
				this.status = 'error';
				this.opening.anyway();
			}
			this.error = unread;
		} finally {
			this.#running = false;
			this.#schedule();
		}
	}

	/** Stop, and keep nothing of it in this browser: this person may not read it. */
	#shut() {
		this.#copy.drop();
		this.close();
	}

	#others = (repos: readonly string[]) => repos.filter((repo) => repo !== this.did);

	/** Who has written, from the records held: whose blocks are read. */
	protected noteWriters() {
		const seen = new Set<string>();
		for (const { repo } of this.recs.values()) if (repo !== this.#options.not) seen.add(repo);
		const list = [...seen].sort();
		if (list.join(' ') !== this.writers.join(' ')) this.writers = list;
	}
}
