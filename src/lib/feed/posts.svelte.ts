import { SvelteMap } from 'svelte/reactivity';
import { XrpcError } from '#lib/atproto/xrpc.ts';
import { getPosts, POSTS_PER_CALL, type Asker } from './appview.ts';
import type { PostView } from './types.ts';

/**
 * Post views, by URI, read from the AppView a call of 25 at a time and only
 * for the posts a page is about to show. A post Jetstream has just seen can
 * reach the room a moment before the AppView has it, so a post that comes
 * back missing is asked for again a few times before it counts as gone.
 */

/** A refusal from the person's server (not allowed, not signed in for it), as against no answer or a fault. */
const refused = (error: unknown) =>
	error instanceof XrpcError && error.status >= 400 && error.status < 500 && error.status !== 429;

/** How long to wait before asking again for a post the AppView didn't have, each time. */
const AGAIN_MS = [1500, 5000, 15000];
/** How many calls are in the air at once. */
const LANES = 2;

class Posts {
	/** Each post asked for. `null`: the AppView has no such post (deleted, or its account gone). */
	readonly views = new SvelteMap<string, PostView | null>();
	/** Signed in, but the person's server would not pass questions on, so what they have liked is not known. */
	blind = $state(false);

	#asker: Asker = null;
	#viewer: string | null = null;

	/** Who asks the AppView, for a page that reads more than posts (a thread). */
	get asker(): Asker {
		return this.#asker;
	}
	#wanted = new Set<string>();
	#queue: string[] = [];
	#queued = new Set<string>();
	#tries = new Map<string, number>();
	#flying = 0;

	/**
	 * Whose eyes the views are seen through. When that changes (someone signs
	 * in or out), every post is read again, since what they have liked,
	 * muted or blocked changes with it.
	 */
	seeAs(viewer: string | null, asker: Asker) {
		if (viewer === this.#viewer) {
			this.#asker = asker;
			return;
		}
		this.#viewer = viewer;
		this.#asker = asker;
		this.blind = false;
		this.#tries.clear();
		this.#ask([...this.#wanted], true);
	}

	/** Ask for the posts not asked for yet. */
	want(uris: Iterable<string>) {
		const fresh: string[] = [];
		for (const uri of uris) {
			if (!uri || this.#wanted.has(uri)) continue;
			this.#wanted.add(uri);
			fresh.push(uri);
		}
		this.#ask(fresh, false);
	}

	/** Ask again for posts already read, for their counts as they are now. */
	refresh(uris: Iterable<string>) {
		this.#ask(
			[...uris].filter((uri) => this.#wanted.has(uri)),
			true
		);
	}

	get(uri: string) {
		return this.views.get(uri);
	}

	/** A view read some other way (a thread), kept for the feed too. */
	put(view: PostView) {
		this.#wanted.add(view.uri);
		this.views.set(view.uri, view);
	}

	/** Change a view in place, as when the person likes it. */
	patch(uri: string, change: (view: PostView) => PostView) {
		const view = this.views.get(uri);
		if (view) this.views.set(uri, change(view));
	}

	/** A post the person has just deleted: shown as gone, as the AppView will soon have it. */
	gone(uri: string) {
		if (this.views.has(uri)) this.views.set(uri, null);
	}

	#ask(uris: string[], again: boolean) {
		for (const uri of uris) {
			if (this.#queued.has(uri) || (!again && this.views.has(uri))) continue;
			this.#queued.add(uri);
			this.#queue.push(uri);
		}
		this.#pump();
	}

	#pump() {
		while (this.#flying < LANES && this.#queue.length) {
			const batch = this.#queue.splice(0, POSTS_PER_CALL);
			this.#flying++;
			this.#read(batch).finally(() => {
				this.#flying--;
				this.#pump();
			});
		}
	}

	async #read(batch: string[]) {
		const viewer = this.#viewer;
		let views: PostView[];
		try {
			views = await getPosts(this.#asker, batch);
		} catch (e) {
			if (this.#asker) {
				// Read what anyone can. If their server refused (rather than failing to answer),
				// stop asking through it, and say what is missing.
				console.warn('Feed: reading posts as the signed-in person', e);
				if (refused(e)) {
					this.#asker = null;
					this.blind = true;
				}
				views = await getPosts(null, batch).catch(() => []);
			} else {
				console.warn('Feed: reading posts', e);
				views = [];
			}
		}
		for (const uri of batch) this.#queued.delete(uri);
		// Someone signed in or out while this was in the air: those views are no longer theirs.
		if (viewer !== this.#viewer) return;

		const got = new Map(views.map((view) => [view.uri, view]));
		for (const uri of batch) {
			const view = got.get(uri);
			if (view) {
				this.#tries.delete(uri);
				this.views.set(uri, view);
				continue;
			}
			const tries = this.#tries.get(uri) ?? 0;
			if (tries >= AGAIN_MS.length) {
				this.views.set(uri, null);
				continue;
			}
			this.#tries.set(uri, tries + 1);
			setTimeout(() => this.#ask([uri], true), AGAIN_MS[tries]);
		}
	}
}

export const posts = new Posts();
