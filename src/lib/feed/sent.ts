/**
 * What the composer sent, taken into the Feed's posts at once, before the
 * AppView has caught up: a reply shows under its post and the post's reply
 * count goes up, an edit's words change, and a deleted post goes. Each is
 * read again from the AppView afterwards, which brings pictures and cards,
 * since a post's record holds only references to them.
 *
 * Pure apart from the store it is handed, so it can be tested without one.
 */

import type { Sent } from '#lib/bluesky/composer.svelte.ts';
import type { Posted } from '#lib/bluesky/post.ts';
import { parseAtUri, type Author, type PostView } from './types.ts';

/** The parts of the posts store this needs (posts.svelte.ts). */
export type Store = {
	put(view: PostView): void;
	patch(uri: string, change: (view: PostView) => PostView): void;
	refresh(uris: Iterable<string>): void;
	gone(uri: string): void;
};

/** A post just made, as a view: its record, no embed until the AppView's view of it arrives. */
export function freshView(post: Posted, author: Author, replies: number): PostView {
	return {
		uri: post.uri,
		cid: post.cid,
		author,
		record: post.record,
		replyCount: replies,
		repostCount: 0,
		likeCount: 0,
		quoteCount: 0,
		indexedAt: post.record.createdAt,
		viewer: {}
	};
}

const counted = (view: PostView, by: number): PostView => ({
	...view,
	replyCount: Math.max(0, (view.replyCount ?? 0) + by)
});

export function takeSent(sent: Sent, store: Store, author: (did: string) => Author) {
	if (sent.kind === 'posted') {
		// Only a reply belongs to a post the Feed may be showing.
		const did = parseAtUri(sent.posts[0]?.uri ?? '')?.did;
		if (sent.intent.kind !== 'reply' || !did) return;
		store.patch(sent.intent.uri, (view) => counted(view, 1));
		const who = author(did);
		const last = sent.posts.length - 1;
		// In a thread, each post but the last has one reply: the next.
		sent.posts.forEach((post, i) => store.put(freshView(post, who, i < last ? 1 : 0)));
		store.refresh(sent.posts.map((post) => post.uri));
	} else if (sent.kind === 'edited') {
		const { uri, cid, record } = sent.post;
		store.patch(uri, (view) => ({ ...view, cid, record }));
		store.refresh([uri]);
	} else {
		if (sent.intent.kind === 'reply') store.patch(sent.intent.uri, (view) => counted(view, -1));
		for (const uri of sent.uris) store.gone(uri);
	}
}
