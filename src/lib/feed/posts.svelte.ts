import { SvelteMap } from 'svelte/reactivity';
import { XrpcError } from '#lib/atproto/xrpc.ts';
import { getPosts, notFound, POSTS_PER_CALL, type Asker } from './appview.ts';
import type { PostView } from './types.ts';

/**
 * Post views, by URI, read from the AppView a call of 25 at a time and only
 * for the posts a page is about to show. A post Jetstream has just seen can
 * reach the room a moment before the AppView has it, so a post that comes
 * back missing is asked for again a few times before it counts as gone. A
 * call that gets no answer says nothing about its posts: they stay as they
 * are, and are asked for again until it does.
 */

/** A refusal from the person's server (not allowed, not signed in for it), as against no answer or a fault. */
const refused = (error: unknown) =>
	error instanceof XrpcError && error.status >= 400 && error.status < 500 && error.status !== 429;

/** How long to wait before asking again for a post the AppView didn't have, each time. */
const AGAIN_MS = [1500, 5000, 15000];
/** How long to wait before asking again after no answer: twice as long each time, up to a minute. */
const SILENT_MS = 5000;
const SILENT_MOST_MS = 60_000;
/** How long a call's list of posts may be. The AppView takes no address much over 8,000 characters. */
const CALL_CHARS = 6000;
/** How many calls are in the air at once. */
const LANES = 2;

class Posts {
	/** Each post asked for. `null`: the AppView has no such post (deleted, or its account gone). */
	readonly views = new SvelteMap<string, PostView | null>();
	/** Signed in, but the person's server would not pass questions on, so what they have liked is not known. */
	blind = $state(false);

	#asker: Asker = null;
	#viewer: string | null = null;

	#wanted = new Set<string>();
	#queue: string[] = [];
	#queued = new Set<string>();
	#tries = new Map<string, number>();
	/** Calls in a row that got no answer. */
	#silent = 0;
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
		if (!this.#behind(view)) this.views.set(view.uri, view);
	}

	/**
	 * Whether a view is from before the edit the one held already shows, as it
	 * is for a while after the person edits a post here (sent.ts).
	 */
	#behind(view: PostView) {
		return !!this.views.get(view.uri)?.editedAt && !view.editedAt;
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

	/**
	 * Ask the AppView as the person, and if their server won't pass it on (or
	 * doesn't answer), as anyone. Once it has refused something anyone may
	 * read, it is not asked again.
	 */
	async asPerson<T>(read: (asker: Asker) => Promise<T>): Promise<T> {
		const asker = this.#asker;
		if (!asker) return read(null);
		try {
			return await read(asker);
		} catch (e) {
			if (notFound(e)) throw e;
			console.warn('Feed: reading as the signed-in person', e);
			const answer = await read(null);
			if (refused(e) && asker === this.#asker) {
				this.#asker = null;
				this.blind = true;
			}
			return answer;
		}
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
			let n = 0;
			let chars = 0;
			while (n < Math.min(this.#queue.length, POSTS_PER_CALL)) {
				chars += encodeURIComponent(this.#queue[n]).length;
				if (n && chars > CALL_CHARS) break;
				n++;
			}
			const batch = this.#queue.splice(0, n);
			this.#flying++;
			this.#read(batch).finally(() => {
				this.#flying--;
				this.#pump();
			});
		}
	}

	async #read(batch: string[]) {
		const viewer = this.#viewer;
		/** Null when nothing answered. */
		let views: PostView[] | null = null;
		try {
			views = await this.asPerson((asker) => getPosts(asker, batch));
		} catch (e) {
			console.warn('Feed: reading posts', e);
			// The AppView refused, and would again: as good as an answer without them.
			if (refused(e)) views = [];
		}
		for (const uri of batch) this.#queued.delete(uri);
		// Someone signed in or out while this was in the air: those views are no longer theirs.
		if (viewer !== this.#viewer) return this.#ask(batch, true);
		if (!views) {
			const wait = Math.min(SILENT_MOST_MS, SILENT_MS * 2 ** this.#silent++);
			setTimeout(() => this.#ask(batch, true), wait);
			return;
		}
		this.#silent = 0;

		const got = new Map(views.map((view) => [view.uri, view]));
		for (const uri of batch) {
			const view = got.get(uri);
			const tries = this.#tries.get(uri) ?? 0;
			// An edit the AppView still hasn't got after the last try is one it won't show.
			if (view && (!this.#behind(view) || tries >= AGAIN_MS.length)) {
				this.#tries.delete(uri);
				this.views.set(uri, view);
				continue;
			}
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
