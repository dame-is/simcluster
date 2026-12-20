import { SvelteSet } from 'svelte/reactivity';
import { account } from '#lib/atproto/account.svelte.ts';
import { BLUESKY } from '#lib/atproto/config.ts';
import { missingScope, own, XrpcError } from '#lib/atproto/xrpc.ts';
import { profiles } from '#lib/directory/profiles.svelte.ts';
import { PUBLIC_APPVIEW } from './appview.ts';
import { feed } from './feed.svelte.ts';
import { posts } from './posts.svelte.ts';
import { detect, facetsFor, graphemes, MAX_GRAPHEMES } from './richtext.ts';
import { parseAtUri, type PostRecord, type PostView } from './types.ts';

/**
 * What a signed-in person does to a post from the Feed room: like it,
 * repost it, take either back, or reply. Each is a record written to (or
 * deleted from) their own repo on their own server, the same record
 * Bluesky's app would write, so it shows on Bluesky as theirs.
 *
 * What they do shows at once, and is taken back if their server refuses.
 */

/** Why something didn't happen, in words. */
function why(e: unknown, doing: string): string {
	if (e instanceof XrpcError && missingScope(e.error) && doing === 'reply') {
		// The reply box offers to allow it once this is set.
		account.cannotPost();
		return 'The reply wasn’t sent: this sign-in doesn’t allow posting to Bluesky.';
	}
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

	/** Whether the person can act from here, and if not, why not. */
	get standing(): 'out' | 'stale' | 'blind' | 'ok' {
		if (account.status !== 'in' || !account.session) return 'out';
		if (account.stale) return 'stale';
		if (posts.blind) return 'blind';
		return 'ok';
	}

	/** Why someone signed in has to sign in again before taking part, when they do. */
	get again(): string | null {
		if (this.standing === 'stale')
			return 'Your sign-in is from before the Feed could like and repost. Sign in again to allow it.';
		if (this.standing === 'blind')
			return 'Your server wouldn’t let the site read posts as you, so it can’t tell what you have already liked or reposted. Signing in again may put that right.';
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

	/** Like the post, or take the like back. */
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
			this.problem = why(e, 'like posts');
		} finally {
			this.busy.delete(key);
		}
	}

	/** Repost the post, or undo the repost. */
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
			this.problem = why(e, 'repost');
		} finally {
			this.busy.delete(key);
		}
	}

	/**
	 * Reply to a post. Mentions are looked up first: the cluster's own
	 * handles from the Directory's list, anyone else's from Bluesky's public
	 * API. Gives back the reply as a view, to show straight away.
	 */
	async reply(parent: PostView, raw: string): Promise<PostView | null> {
		const text = raw.trim();
		const key = `reply ${parent.uri}`;
		if (this.standing !== 'ok' || account.posting === 'no' || this.busy.has(key) || !text)
			return null;
		if (graphemes(text) > MAX_GRAPHEMES) {
			this.problem = `A reply can be ${MAX_GRAPHEMES} characters at most.`;
			return null;
		}
		this.busy.add(key);
		this.problem = null;
		try {
			const found = detect(text);
			const dids = await lookUp(
				found.flatMap((item) => (item.kind === 'mention' ? [item.handle] : []))
			);
			const facets = facetsFor(found, dids);
			const root = parent.record.reply?.root ?? { uri: parent.uri, cid: parent.cid };
			const lang = typeof navigator !== 'undefined' ? navigator.language?.split('-')[0] : '';
			const record: PostRecord = {
				text,
				...(facets.length ? { facets } : {}),
				reply: { root, parent: { uri: parent.uri, cid: parent.cid } },
				...(lang ? { langs: [lang] } : {}),
				createdAt: new Date().toISOString()
			};
			const made = await this.#create(BLUESKY.post, record);
			posts.patch(parent.uri, (v) => ({ ...v, replyCount: (v.replyCount ?? 0) + 1 }));
			const did = account.did!;
			const profile = profiles.get(did);
			const view: PostView = {
				uri: made.uri,
				cid: made.cid,
				author: {
					did,
					handle: profile?.handle ?? account.handle ?? did,
					displayName: profile?.displayName,
					avatar: profile?.avatar
				},
				record: { $type: BLUESKY.post, ...record },
				replyCount: 0,
				repostCount: 0,
				likeCount: 0,
				quoteCount: 0,
				indexedAt: record.createdAt,
				viewer: {}
			};
			posts.put(view);
			return view;
		} catch (e) {
			this.problem = why(e, 'reply');
			return null;
		} finally {
			this.busy.delete(key);
		}
	}
}

/** The DIDs behind handles mentioned in a reply. A handle that can't be found stays plain text. */
async function lookUp(handles: string[]): Promise<Map<string, string>> {
	const dids = new Map<string, string>();
	const members = feed.directory?.members ?? [];
	await Promise.all(
		[...new Set(handles)].map(async (handle) => {
			const member = members.find((m) => m.handle.toLowerCase() === handle);
			if (member) {
				dids.set(handle, member.did);
				return;
			}
			try {
				const res = await fetch(
					`${PUBLIC_APPVIEW}/xrpc/com.atproto.identity.resolveHandle?handle=${encodeURIComponent(handle)}`,
					{ credentials: 'omit' }
				);
				if (!res.ok) return;
				const { did } = (await res.json()) as { did?: string };
				if (typeof did === 'string' && did.startsWith('did:')) dids.set(handle, did);
			} catch {
				// Left as text.
			}
		})
	);
	return dids;
}

export const actions = new Actions();
