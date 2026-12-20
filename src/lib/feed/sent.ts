/**
 * What the person sends from the site, taken into the Feed at once, before
 * Jetstream and the AppView have caught up: a new post, reply or quote goes
 * into the timeline (where the Feed would show it anyway) and gets a view,
 * the post it answers or quotes counts it, an edit's words change, and a
 * deleted post goes. Each is read again from the AppView afterwards, which
 * brings pictures and cards, since a post's record only points at them.
 *
 * Counts follow the records themselves (`reply.parent`, a quoted record),
 * not what the composer was opened for, so a thread or a post that quotes
 * by a pasted link counts right too.
 *
 * Pure apart from what it is handed, so it can be tested without a page.
 */

import type { Sent } from '#lib/bluesky/composer.svelte.ts';
import type { Posted } from '#lib/bluesky/post.ts';
import type { Change } from './timeline.ts';
import { parseAtUri, type Author, type PostRecord, type PostView } from './types.ts';

/** The parts of the posts store this needs (posts.svelte.ts). */
export type Store = {
	get(uri: string): PostView | null | undefined;
	put(view: PostView): void;
	patch(uri: string, change: (view: PostView) => PostView): void;
	refresh(uris: Iterable<string>): void;
	gone(uri: string): void;
};

export type Into = {
	posts: Store;
	/** The timeline (feed.svelte.ts), which keeps only what its filter wants. */
	timeline: (change: Change) => void;
	/** Who wrote a post, for its view. */
	author: (did: string) => Author;
	now?: number;
};

/** A post just made, as a view: its record, no embed until the AppView's view of it arrives. */
export function freshView(post: Posted, author: Author): PostView {
	return {
		uri: post.uri,
		cid: post.cid,
		author,
		record: post.record,
		replyCount: 0,
		repostCount: 0,
		likeCount: 0,
		quoteCount: 0,
		indexedAt: post.record.createdAt,
		viewer: {}
	};
}

/** The post a record quotes, if it quotes one. */
export function quotedBy(record: PostRecord | undefined): string | null {
	const embed = record?.embed as {
		$type?: string;
		record?: { uri?: unknown; record?: { uri?: unknown } };
	};
	const uri =
		embed?.$type === 'app.bsky.embed.record'
			? embed.record?.uri
			: embed?.$type === 'app.bsky.embed.recordWithMedia'
				? embed.record?.record?.uri
				: null;
	return typeof uri === 'string' && parseAtUri(uri)?.collection === 'app.bsky.feed.post'
		? uri
		: null;
}

const count =
	(key: 'replyCount' | 'quoteCount', by: number) =>
	(view: PostView): PostView => ({ ...view, [key]: Math.max(0, (view[key] ?? 0) + by) });

export function takeSent(sent: Sent, into: Into) {
	const { posts, timeline } = into;
	const now = into.now ?? Date.now();

	if (sent.kind === 'posted') {
		for (const post of sent.posts) {
			const did = parseAtUri(post.uri)?.did;
			if (!did) continue;
			posts.put(freshView(post, into.author(did)));
			const made = Date.parse(post.record.createdAt);
			const reply = post.record.reply;
			timeline({
				kind: 'post',
				uri: post.uri,
				did,
				at: Number.isFinite(made) ? Math.min(made, now) : now,
				reply: reply ? { parent: reply.parent.uri, root: reply.root.uri } : null
			});
		}
		// After every view is in, so each post of a thread counts the one under it.
		for (const post of sent.posts) {
			const parent = post.record.reply?.parent.uri;
			if (parent) posts.patch(parent, count('replyCount', 1));
			const quoted = quotedBy(post.record);
			if (quoted) posts.patch(quoted, count('quoteCount', 1));
		}
		posts.refresh(sent.posts.map((post) => post.uri));
	} else if (sent.kind === 'edited') {
		const { uri, cid, record } = sent.post;
		posts.patch(uri, (view) => ({ ...view, cid, record, editedAt: new Date(now).toISOString() }));
		posts.refresh([uri]);
	} else {
		for (const uri of sent.uris) {
			const record = posts.get(uri)?.record;
			const parent = record?.reply?.parent.uri;
			if (parent) posts.patch(parent, count('replyCount', -1));
			const quoted = quotedBy(record);
			if (quoted) posts.patch(quoted, count('quoteCount', -1));
			posts.gone(uri);
			timeline({ kind: 'delete', uri, at: now });
		}
	}
}
