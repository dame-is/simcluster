import { SvelteMap, SvelteSet } from 'svelte/reactivity';
import { XrpcError } from '#lib/atproto/xrpc.ts';
import { getPosts, notFound, POSTS_PER_CALL, type Asker } from './appview.ts';
import type { PostView } from './types.ts';

/**
 * Post views, by URI, read from the AppView a call of 25 at a time and only
 * for the posts a page is about to show. A post Jetstream has just seen can
 * reach the room a moment before the AppView has it, so a post that comes
 * back missing is asked for again a few times before it counts as gone. A
 * call that gets no answer says nothing about its posts: they stay as they
 * are and wait together, and one call at a time tries again. Once anything
 * answers, or the browser is back online, all of them are asked for at once.
 */

/** A refusal from the person's server (not allowed, not signed in for it), as against no answer or a fault. */
const refused = (error: unknown) =>
	error instanceof XrpcError && error.status >= 400 && error.status < 500 && error.status !== 429;

/** Whether the person's server won't pass a question on: it refuses to, or doesn't know how. */
const wontPassOn = (error: unknown) =>
	refused(error) || (error instanceof XrpcError && error.status === 501);

/** How long to wait before asking again for a post the AppView didn't have, each time. */
const AGAIN_MS = [1500, 5000, 15000];
/** How long to wait before asking again after no answer: twice as long each time, up to a minute. */
const SILENT_MS = 1500;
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
	/**
	 * Posts shown as anyone sees them until the person's own server answers for
	 * them, those read before they were signed in among them.
	 */
	readonly borrowed = new SvelteSet<string>();

	#asker: Asker = null;
	#viewer: string | null = null;

	#wanted = new Set<string>();
	#queue: string[] = [];
	#queued = new Set<string>();
	#tries = new Map<string, number>();
	/** Posts whose last call got no answer, waiting to be asked for again. */
	#unanswered = new Set<string>();
	#waiting: ReturnType<typeof setTimeout> | undefined;
	/** Waits since anything last answered. Calls that fail during one wait count once. */
	#silent = 0;
	#flying = 0;

	constructor() {
		if (typeof window !== 'undefined') {
			window.addEventListener('online', () => {
				this.#silent = 0;
				this.#askUnanswered();
			});
		}
	}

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
		this.borrowed.clear();
		if (asker) for (const [uri, view] of this.views) if (view) this.borrowed.add(uri);
		this.#tries.clear();
		this.#silent = 0;
		clearTimeout(this.#waiting);
		this.#waiting = undefined;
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
		if (this.#behind(view)) return;
		this.borrowed.delete(view.uri);
		this.views.set(view.uri, view);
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
	 * Ask the AppView as the person, and if their server won't pass it on, as
	 * anyone. Once it has refused something anyone may read, it is not asked
	 * again. When it only fails, so does this: what anyone sees leaves out what
	 * the person has liked and whom they block.
	 */
	async asPerson<T>(read: (asker: Asker) => Promise<T>): Promise<T> {
		const asker = this.#asker;
		if (!asker) return read(null);
		try {
			const answer = await read(asker);
			if (asker === this.#asker) this.#answered();
			return answer;
		} catch (e) {
			if (notFound(e) || !wontPassOn(e)) throw e;
			console.warn('Feed: reading as the signed-in person', e);
			const answer = await read(null);
			if (asker === this.#asker) {
				this.#asker = null;
				this.blind = true;
			}
			return answer;
		}
	}

	#ask(uris: string[], again: boolean) {
		for (const uri of uris) {
			this.#unanswered.delete(uri);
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

	/** Put posts by to be asked for again after a wait. A call's worth goes first, to see if anything answers. */
	#noAnswer(batch: string[]) {
		for (const uri of batch) this.#unanswered.add(uri);
		if (this.#waiting) return;
		const wait = Math.min(SILENT_MOST_MS, SILENT_MS * 2 ** this.#silent++);
		this.#waiting = setTimeout(() => this.#askUnanswered(POSTS_PER_CALL), wait);
	}

	/** Something was answered: what is waiting is asked for at once. */
	#answered() {
		this.#silent = 0;
		if (this.#unanswered.size) this.#askUnanswered();
	}

	#askUnanswered(most = Infinity) {
		clearTimeout(this.#waiting);
		this.#waiting = undefined;
		this.#ask([...this.#unanswered].slice(0, most), true);
	}

	/** Show the posts of a batch there is nothing to show of yet as anyone sees them. */
	async #borrow(batch: string[]) {
		const viewer = this.#viewer;
		const bare = batch.filter((uri) => !this.views.has(uri));
		if (!bare.length) return;
		const views = await getPosts(null, bare).catch(() => []);
		if (viewer !== this.#viewer) return;
		for (const view of views) {
			if (this.views.has(view.uri)) continue;
			this.borrowed.add(view.uri);
			this.views.set(view.uri, view);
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
			else if (this.#asker) await this.#borrow(batch);
		}
		for (const uri of batch) this.#queued.delete(uri);
		// Someone signed in or out while this was in the air: those views are no longer theirs.
		if (viewer !== this.#viewer) return this.#ask(batch, true);
		if (!views) return this.#noAnswer(batch);
		this.#answered();

		const got = new Map(views.map((view) => [view.uri, view]));
		for (const uri of batch) {
			const view = got.get(uri);
			// What anyone sees and they don't, such as a post by someone they block, goes at once.
			if (this.borrowed.delete(uri) && !view) this.views.delete(uri);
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
