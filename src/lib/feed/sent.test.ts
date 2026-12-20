import { describe, expect, it } from 'vitest';
import type { Posted } from '#lib/bluesky/post.ts';
import { takeSent, type Store } from './sent.ts';
import type { PostView } from './types.ts';

const ME = 'did:plc:me';
const PARENT = 'at://did:plc:them/app.bsky.feed.post/3parent';

function posted(rkey: string, text: string, parent = PARENT): Posted {
	const uri = `at://${ME}/app.bsky.feed.post/${rkey}`;
	return {
		uri,
		cid: `bafy${rkey}`,
		url: `https://bsky.app/profile/${ME}/post/${rkey}`,
		record: {
			$type: 'app.bsky.feed.post',
			text,
			reply: { root: { uri: PARENT, cid: 'bafyp' }, parent: { uri: parent, cid: 'bafyx' } },
			createdAt: '2026-12-20T12:00:00.000Z'
		}
	};
}

function store(start: PostView[] = []) {
	const views = new Map<string, PostView | null>(start.map((v) => [v.uri, v]));
	const refreshed: string[][] = [];
	const s: Store = {
		put: (view) => void views.set(view.uri, view),
		patch: (uri, change) => {
			const view = views.get(uri);
			if (view) views.set(uri, change(view));
		},
		refresh: (uris) => void refreshed.push([...uris]),
		gone: (uri) => {
			if (views.has(uri)) views.set(uri, null);
		}
	};
	return { s, views, refreshed };
}

const parentView = {
	uri: PARENT,
	cid: 'bafyp',
	author: { did: 'did:plc:them', handle: 'them.test' },
	record: { text: 'hello', createdAt: '2026-12-20T11:00:00.000Z' },
	indexedAt: '2026-12-20T11:00:00.000Z',
	replyCount: 2
} satisfies PostView;

const author = (did: string) => ({ did, handle: 'me.test' });

describe('takeSent', () => {
	it('shows a reply at once, counts it on its post, and reads it again', () => {
		const { s, views, refreshed } = store([parentView]);
		const reply = posted('3a', 'hi back');
		takeSent({ kind: 'posted', intent: { kind: 'reply', uri: PARENT }, posts: [reply] }, s, author);
		expect(views.get(PARENT)?.replyCount).toBe(3);
		expect(views.get(reply.uri)).toMatchObject({
			uri: reply.uri,
			cid: reply.cid,
			author: { did: ME, handle: 'me.test' },
			record: { text: 'hi back' },
			replyCount: 0
		});
		expect(views.get(reply.uri)?.embed).toBeUndefined();
		expect(refreshed).toEqual([[reply.uri]]);
	});

	it('gives each post of a thread but the last one reply', () => {
		const { s, views } = store([parentView]);
		const one = posted('3a', 'one');
		const two = posted('3b', 'two', one.uri);
		takeSent(
			{ kind: 'posted', intent: { kind: 'reply', uri: PARENT }, posts: [one, two] },
			s,
			author
		);
		expect(views.get(one.uri)?.replyCount).toBe(1);
		expect(views.get(two.uri)?.replyCount).toBe(0);
		expect(views.get(PARENT)?.replyCount).toBe(3);
	});

	it('leaves the Feed alone for a new post or a quote', () => {
		const { s, views, refreshed } = store([parentView]);
		const post = posted('3a', 'new');
		takeSent({ kind: 'posted', intent: { kind: 'new' }, posts: [post] }, s, author);
		takeSent({ kind: 'posted', intent: { kind: 'quote', uri: PARENT }, posts: [post] }, s, author);
		expect(views.has(post.uri)).toBe(false);
		expect(views.get(PARENT)?.replyCount).toBe(2);
		expect(refreshed).toEqual([]);
	});

	it('changes an edited post’s words and version, and reads it again', () => {
		const mine = { ...parentView, uri: posted('3a', '').uri, replyCount: 0 };
		const { s, views, refreshed } = store([mine]);
		const edited = { ...posted('3a', 'fixed the typo'), cid: 'bafynew' };
		takeSent({ kind: 'edited', post: edited }, s, author);
		expect(views.get(mine.uri)).toMatchObject({
			cid: 'bafynew',
			record: { text: 'fixed the typo' }
		});
		expect(refreshed).toEqual([[mine.uri]]);
	});

	it('takes a deleted reply away and its count back', () => {
		const { s, views } = store([parentView]);
		const reply = posted('3a', 'oops');
		takeSent({ kind: 'posted', intent: { kind: 'reply', uri: PARENT }, posts: [reply] }, s, author);
		takeSent(
			{ kind: 'deleted', intent: { kind: 'reply', uri: PARENT }, uris: [reply.uri] },
			s,
			author
		);
		expect(views.get(reply.uri)).toBeNull();
		expect(views.get(PARENT)?.replyCount).toBe(2);
	});

	it('never counts below nothing', () => {
		const { s, views } = store([{ ...parentView, replyCount: 0 }]);
		takeSent({ kind: 'deleted', intent: { kind: 'reply', uri: PARENT }, uris: [] }, s, author);
		expect(views.get(PARENT)?.replyCount).toBe(0);
	});
});
