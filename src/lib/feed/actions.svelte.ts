import { SvelteSet } from 'svelte/reactivity';
import { account } from '#lib/atproto/account.svelte.ts';
import { BLUESKY } from '#lib/atproto/config.ts';
import { missingScope, own, XrpcError } from '#lib/atproto/xrpc.ts';
import { composer, type Sent } from '#lib/bluesky/composer.svelte.ts';
import { profiles } from '#lib/directory/profiles.svelte.ts';
import { feed } from './feed.svelte.ts';
import { posts } from './posts.svelte.ts';
import { takeSent } from './sent.ts';
import { POST } from './timeline.ts';
import { parseAtUri, type PostView } from './types.ts';

/**
 * What a signed-in person does to a post from the Feed room: like it,
 * repost it, take either back, or delete a post of their own. Each is a
 * record written to (or deleted from) their own repo on their own server,
 * the same record Bluesky's app would write, so it shows on Bluesky as
 * theirs. Replying, quoting and editing open the site's composer
 * (src/lib/bluesky/), and what it sends is taken in here too (sent.ts).
 *
 * What they do shows at once, and is taken back if their server refuses.
 *
 * Liking and reposting need their own permission (REACT_SCOPES), which
 * signing in may have left out. Then pressing either asks them to allow it
 * at their host first (Overlays.svelte).
 */

function why(e: unknown, doing: string): string {
	if (e instanceof XrpcError && missingScope(e.error))
		return `Your sign-in is from before the feed could ${doing}. Sign in again to allow it.`;
	if (e instanceof XrpcError && e.status === 401)
		return 'Your sign-in has run out. Sign in again to carry on.';
	if (typeof navigator !== 'undefined' && navigator.onLine === false)
		return 'You seem to be offline. Try again once you’re back.';
	return `That didn’t go through: ${e instanceof Error ? e.message : 'your server refused'}.`;
}

type Created = { uri: string; cid: string };

class Actions {
	/** Posts with something on its way, by `kind uri`, so a button can't be pressed twice. */
	readonly busy = new SvelteSet<string>();
	/** What went wrong last, in words for the person. */
	problem = $state<string | null>(null);

	/**
	 * Whether the person can like and repost from here, and if not, why not:
	 * signed out, a sign-in from before the site asked for what it does now,
	 * a sign-in that left liking out, a server that won't let the site read
	 * posts as them, or one that isn't answering.
	 */
	get standing(): 'out' | 'stale' | 'unallowed' | 'blind' | 'silent' | 'ok' {
		if (account.status !== 'in' || !account.session) return 'out';
		if (account.stale) return 'stale';
		if (account.reacting === 'no') return 'unallowed';
		if (posts.blind) return 'blind';
		if (posts.borrowed.size) return 'silent';
		return 'ok';
	}

	/** Why someone signed in can't like or repost yet, when they can't. */
	get again(): string | null {
		if (this.standing === 'stale')
			return 'Your sign-in is from before the Feed could like and repost. Sign in again to allow it.';
		if (this.standing === 'unallowed')
			return `Liking and reposting from here need your OK at ${account.server ?? 'your host'}. It also lets the Feed see posts as you do, so it knows what you’ve already liked.`;
		if (this.standing === 'blind')
			return 'Your server wouldn’t let the site read posts as you, so it can’t tell what you have already liked or reposted. Signing in again may put that right.';
		if (this.standing === 'silent')
			return 'Your server isn’t answering just now, so posts show as anyone sees them, without what you have already liked or reposted. The site keeps asking it.';
		return null;
	}

	async #create(collection: string, record: Record<string, unknown>): Promise<Created> {
		const session = account.session!;
		return own<Created>(session, 'com.atproto.repo.createRecord', {
			body: { repo: session.did, collection, record: { $type: collection, ...record } }
		});
	}

	async #delete(collection: string, uri: string) {
		const session = account.session!;
		const rkey = parseAtUri(uri)?.rkey;
		if (!rkey) return;
		await own(session, 'com.atproto.repo.deleteRecord', {
			body: { repo: session.did, collection, rkey }
		});
	}

	async toggleLike(view: PostView) {
		const key = `like ${view.uri}`;
		if (this.standing !== 'ok' || this.busy.has(key)) return;
		this.busy.add(key);
		this.problem = null;
		const had = view.viewer?.like;
		const shift = (by: number, like: string | undefined) =>
			posts.patch(view.uri, (v) => ({
				...v,
				likeCount: Math.max(0, (v.likeCount ?? 0) + by),
				viewer: { ...v.viewer, like }
			}));
		try {
			if (had) {
				shift(-1, undefined);
				await this.#delete(BLUESKY.like, had);
			} else {
				shift(1, 'pending');
				const made = await this.#create(BLUESKY.like, {
					subject: { uri: view.uri, cid: view.cid },
					createdAt: new Date().toISOString()
				});
				posts.patch(view.uri, (v) => ({ ...v, viewer: { ...v.viewer, like: made.uri } }));
			}
		} catch (e) {
			shift(had ? 1 : -1, had);
			this.problem = this.#unallowed(e) ?? why(e, 'like posts');
		} finally {
			this.busy.delete(key);
		}
	}

	async toggleRepost(view: PostView) {
		const key = `repost ${view.uri}`;
		if (this.standing !== 'ok' || this.busy.has(key)) return;
		this.busy.add(key);
		this.problem = null;
		const had = view.viewer?.repost;
		const shift = (by: number, repost: string | undefined) =>
			posts.patch(view.uri, (v) => ({
				...v,
				repostCount: Math.max(0, (v.repostCount ?? 0) + by),
				viewer: { ...v.viewer, repost }
			}));
		try {
			if (had) {
				shift(-1, undefined);
				await this.#delete(BLUESKY.repost, had);
			} else {
				shift(1, 'pending');
				const made = await this.#create(BLUESKY.repost, {
					subject: { uri: view.uri, cid: view.cid },
					createdAt: new Date().toISOString()
				});
				posts.patch(view.uri, (v) => ({ ...v, viewer: { ...v.viewer, repost: made.uri } }));
			}
		} catch (e) {
			shift(had ? 1 : -1, had);
			this.problem = this.#unallowed(e) ?? why(e, 'repost');
		} finally {
			this.busy.delete(key);
		}
	}

	/** A like or repost refused for want of the permission: say so, and the next press asks for it. */
	#unallowed(e: unknown): string | null {
		if (!(e instanceof XrpcError && missingScope(e.error))) return null;
		account.cannotReact();
		return 'This sign-in can’t like or repost yet. Press again to allow it at your host.';
	}

	/**
	 * Delete one of the person's own posts. That needs posting allowed, which
	 * signing in may have left out; then their server refuses, and the post's
	 * menu offers to allow it.
	 */
	async deletePost(view: PostView): Promise<boolean> {
		const key = `delete ${view.uri}`;
		if (this.standing === 'out' || this.busy.has(key)) return false;
		if (parseAtUri(view.uri)?.did !== account.did) return false;
		this.busy.add(key);
		this.problem = null;
		try {
			await this.#delete(POST, view.uri);
			take({ kind: 'deleted', uris: [view.uri] });
			return true;
		} catch (e) {
			if (e instanceof XrpcError && missingScope(e.error)) {
				account.cannotPost();
				this.problem =
					'This sign-in can’t delete posts. Choose Delete… again to allow it at your host.';
			} else this.problem = why(e, 'delete');
			return false;
		} finally {
			this.busy.delete(key);
		}
	}
}

export const actions = new Actions();

function take(sent: Sent) {
	takeSent(sent, {
		posts,
		timeline: (change) => feed.take(change),
		author: (did) => {
			const profile = profiles.get(did);
			return {
				did,
				handle: profile?.handle ?? (did === account.did ? account.handle : null) ?? did,
				displayName: profile?.displayName,
				avatar: profile?.avatar
			};
		}
	});
}

composer.listen(take);
