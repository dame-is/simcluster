import { untrack } from 'svelte';
import { SvelteMap, SvelteSet } from 'svelte/reactivity';
import { account } from '#lib/atproto/account.svelte.ts';
import { APPVIEW_AUDIENCE, BSKY_METHODS, GRAPH } from '#lib/atproto/config.ts';
import { missingScope, own, XrpcError } from '#lib/atproto/xrpc.ts';
import {
	FIELD,
	mergeViewer,
	newRecord,
	ownRecord,
	readRelationships,
	readViewer,
	sayGraph,
	type GraphKind,
	type Known,
	type Relation
} from './read.ts';

/**
 * How the signed-in person stands with the accounts on the page, and the
 * follows and blocks they make here.
 *
 * Who follows and blocks whom is public on Bluesky, so it is read the way
 * the Directory reads profiles: from Bluesky's public AppView, signed out,
 * thirty accounts a call (`app.bsky.graph.getRelationships`). Who they know
 * in common is not public: it is read as them, one account at a time, by
 * asking their own server to pass `app.bsky.actor.getProfile` on to
 * Bluesky's AppView.
 *
 * Following and blocking write a record into the person's own repo, and
 * undoing either deletes it: what any Bluesky app does. What is written
 * shows straight away; if their server refuses, it is taken back and the
 * page says why.
 *
 * Both, and the read of who they know in common, need the following
 * permission (FOLLOW_SCOPES), which signing in may have left out. Then
 * nothing is asked as them, the buttons are off, and the page offers to
 * allow it (account.following).
 */

const APPVIEW = 'https://public.api.bsky.app';
/** The most accounts one getRelationships call takes. */
const BATCH = 30;
/** How many calls are in the air at once. */
const LANES = 2;
/** How long a refusal stays beside the button. */
const ERROR_MS = 8000;

/** What a follow or block reads as while it is being written. */
const PENDING = 'pending';

class Relations {
	/**
	 * Whose relations these are: who was signed in when they were read. A
	 * state, so a page that asked before anything was read hears when it is.
	 */
	#viewer = $state<string | null>(null);
	#relations = new SvelteMap<string, Relation>();
	/** Who they know in common with each account; null when it could not be read. */
	#known = new SvelteMap<string, Known | null>();
	#busy = new SvelteSet<string>();
	#errors = new SvelteMap<string, string>();
	#failed = new SvelteSet<string>();
	/**
	 * Accounts followed, unfollowed, blocked or unblocked here this visit. For
	 * those the page knows better than Bluesky, whose public answers are
	 * cached for a while, so later reads do not overwrite them.
	 */
	#touched = new Set<string>();
	/** Accounts blocked or unblocked here this visit. */
	#blocked = new Set<string>();
	/** Accounts followed or unfollowed here this visit. */
	#followed = new Set<string>();
	#asked = new Set<string>();
	#askedKnown = new Set<string>();
	#queue: string[] = [];
	#flying = 0;
	#scheduled = false;

	/** Who is signed in now, after forgetting what was read for anyone else. */
	#sync(): string | null {
		const did = account.status === 'in' ? account.did : null;
		// Read without listening: an effect that asks should not run again because it asked.
		if (did === untrack(() => this.#viewer)) return did;
		this.#viewer = did;
		this.#relations.clear();
		this.#known.clear();
		this.#busy.clear();
		this.#errors.clear();
		this.#failed.clear();
		this.#touched.clear();
		this.#blocked.clear();
		this.#followed.clear();
		this.#asked.clear();
		this.#askedKnown.clear();
		this.#queue = [];
		return did;
	}

	/** Whether what is held is for whoever is signed in now. */
	get #current() {
		return account.status === 'in' && !!account.did && account.did === this.#viewer;
	}

	/** How the signed-in person stands with an account; undefined until it has been read. */
	get(did: string): Relation | undefined {
		return this.#current ? this.#relations.get(did) : undefined;
	}

	/** Who they know in common with an account: undefined while it is read, null if it can't be. */
	known(did: string): Known | null | undefined {
		return this.#current ? this.#known.get(did) : undefined;
	}

	/** Whether a follow or block of this account is being written or deleted. */
	busy(did: string) {
		return this.#current && this.#busy.has(did);
	}

	/** Why the last change to this account didn't go through. */
	error(did: string) {
		return this.#current ? this.#errors.get(did) : undefined;
	}

	/**
	 * Whether the person blocked this account here this visit (true), or
	 * unblocked it (false), while the block is being written too. Undefined
	 * if they did neither: src/lib/blocks reads their blocks for itself, and
	 * takes this over what it read, which can be minutes old.
	 */
	blockedHere(did: string): boolean | undefined {
		if (!this.#current || !this.#blocked.has(did)) return undefined;
		return !!this.#relations.get(did)?.blocking;
	}

	/**
	 * Whether the person followed this account here this visit (true), or
	 * unfollowed it (false). Undefined if they did neither. src/lib/blocks
	 * takes it over the follows it read, as it does blockedHere, since a
	 * moderation list doesn't block or mute someone its subscriber follows.
	 */
	followedHere(did: string): boolean | undefined {
		if (!this.#current || !this.#followed.has(did)) return undefined;
		return !!this.#relations.get(did)?.following;
	}

	/** Whether reading how they stand with this account failed. */
	failed(did: string) {
		return this.#current && this.#failed.has(did);
	}

	/** Ask how the person stands with these accounts, those not asked about yet. */
	want(dids: readonly string[]) {
		const viewer = this.#sync();
		if (!viewer) return;
		for (const did of dids) {
			if (!did || did === viewer || this.#asked.has(did)) continue;
			this.#asked.add(did);
			this.#failed.delete(did);
			this.#queue.push(did);
		}
		// Everyone asked for in one go (a page of cards, each asking) goes in as few calls as fit.
		if (this.#queue.length && !this.#scheduled) {
			this.#scheduled = true;
			queueMicrotask(() => {
				this.#scheduled = false;
				this.#pump();
			});
		}
	}

	/** Ask again about an account whose read failed. */
	retry(did: string) {
		this.#asked.delete(did);
		this.want([did]);
	}

	#pump() {
		while (this.#flying < LANES && this.#queue.length && this.#viewer) {
			this.#flying++;
			this.#read(this.#viewer, this.#queue.splice(0, BATCH)).finally(() => {
				this.#flying--;
				this.#pump();
			});
		}
	}

	async #read(viewer: string, batch: string[]) {
		try {
			const params = new URLSearchParams([
				['actor', viewer],
				...batch.map((did) => ['others', did])
			]);
			const res = await fetch(`${APPVIEW}/xrpc/app.bsky.graph.getRelationships?${params}`, {
				credentials: 'omit'
			});
			const body: unknown = await res.json().catch(() => null);
			// An account Bluesky has never seen follows and blocks nobody it knows of.
			const unknown =
				res.status === 400 && (body as { error?: unknown })?.error === 'ActorNotFound';
			if (!res.ok && !unknown) throw new Error(String(res.status));
			const found = readRelationships(body, viewer);
			if (viewer !== this.#viewer) return;
			for (const did of batch) {
				if (!this.#touched.has(did)) this.#relations.set(did, found.get(did) ?? {});
			}
		} catch (e) {
			if (viewer !== this.#viewer) return;
			console.warn('Relations', e);
			for (const did of batch) {
				this.#asked.delete(did);
				this.#failed.add(did);
			}
		}
	}

	/**
	 * Ask who the person follows that follows this account. Their server
	 * passes the request on to Bluesky's AppView, signed as them, so it needs
	 * the permission for it; without it, this is left unknown.
	 */
	wantKnown(did: string) {
		const viewer = this.#sync();
		const session = account.session;
		if (!viewer || !session || did === viewer || this.#askedKnown.has(did)) return;
		if (account.following === 'no') return;
		this.#askedKnown.add(did);
		own(session, BSKY_METHODS.getProfile, { query: { actor: did }, proxy: APPVIEW_AUDIENCE })
			.then((answer) => {
				if (viewer !== this.#viewer) return;
				const read = readViewer(answer, did);
				this.#known.set(did, read?.known ?? null);
				// Read as them and not cached, this is newer than the public answer, except
				// that it doesn't name the record when the account blocks them.
				if (read && !this.#touched.has(did)) {
					this.#relations.set(did, mergeViewer(this.#relations.get(did), read));
				}
			})
			.catch((e) => {
				if (viewer !== this.#viewer) return;
				console.warn('Known followers', e);
				this.#known.set(did, null);
				if (e instanceof XrpcError && missingScope(e.error)) account.cannotFollow();
			});
	}

	follow(did: string) {
		return this.#create(did, 'follow');
	}

	unfollow(did: string) {
		return this.#delete(did, 'follow');
	}

	block(did: string) {
		return this.#create(did, 'block');
	}

	unblock(did: string) {
		return this.#delete(did, 'block');
	}

	/** Start a change to an account, if nothing else is under way for it. */
	#begin(did: string) {
		const viewer = this.#sync();
		const session = account.session;
		if (!viewer || !session || did === viewer || this.#busy.has(did)) return null;
		this.#busy.add(did);
		this.#errors.delete(did);
		this.#touched.add(did);
		return { viewer, session, before: this.#relations.get(did) ?? {} };
	}

	/** Note a follow or block of this account, or the undoing of one, made here. */
	#here(did: string, kind: GraphKind) {
		(kind === 'block' ? this.#blocked : this.#followed).add(did);
	}

	#refused(viewer: string, did: string, kind: GraphKind, before: Relation, e: unknown) {
		if (viewer !== this.#viewer) return;
		console.warn('Relations', e);
		this.#relations.set(did, before);
		(kind === 'block' ? this.#blocked : this.#followed).delete(did);
		// Not allowed after all: the page now says so, and offers to allow it.
		if (e instanceof XrpcError && missingScope(e.error)) account.cannotFollow();
		const text = sayGraph(e);
		this.#errors.set(did, text);
		setTimeout(() => {
			if (this.#errors.get(did) === text) this.#errors.delete(did);
		}, ERROR_MS);
	}

	async #create(did: string, kind: GraphKind) {
		if (this.get(did)?.[FIELD[kind]]) return;
		const begun = this.#begin(did);
		if (!begun) return;
		const { viewer, session, before } = begun;
		this.#here(did, kind);
		this.#relations.set(did, { ...before, [FIELD[kind]]: PENDING });
		try {
			const { uri } = await own<{ uri: string }>(session, 'com.atproto.repo.createRecord', {
				body: { repo: viewer, collection: GRAPH[kind], record: newRecord(kind, did) }
			});
			if (viewer !== this.#viewer) return;
			this.#relations.set(did, { ...this.#relations.get(did), [FIELD[kind]]: uri });
		} catch (e) {
			this.#refused(viewer, did, kind, before, e);
		} finally {
			this.#busy.delete(did);
		}
	}

	async #delete(did: string, kind: GraphKind) {
		const viewer = account.did;
		if (!viewer || !ownRecord(this.get(did), kind, viewer)) return;
		const begun = this.#begin(did);
		if (!begun) return;
		const { session, before } = begun;
		const record = ownRecord(before, kind, viewer)!;
		this.#here(did, kind);
		this.#relations.set(did, { ...before, [FIELD[kind]]: undefined });
		try {
			await own(session, 'com.atproto.repo.deleteRecord', {
				body: { repo: viewer, collection: GRAPH[kind], rkey: record.rkey }
			});
		} catch (e) {
			// Already gone is what was wanted.
			if (!(e instanceof XrpcError && e.error === 'RecordNotFound')) {
				this.#refused(viewer, did, kind, before, e);
			}
		} finally {
			this.#busy.delete(did);
		}
	}
}

export const relations = new Relations();
