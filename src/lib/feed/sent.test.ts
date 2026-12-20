import { describe, expect, it } from 'vitest';
import type { Posted } from '#lib/bluesky/post.ts';
import { quotedBy, takeSent, type Store } from './sent.ts';
import type { Change } from './timeline.ts';
import type { PostView } from './types.ts';

type Written = Posted['record'];

const ME = 'did:plc:me';
const PARENT = 'at://did:plc:them/app.bsky.feed.post/3parent';
const OTHER = 'at://did:plc:them/app.bsky.feed.post/3other';
const NOW = Date.parse('2026-12-20T12:00:30.000Z');

function posted(rkey: string, text: string, extra: Partial<Written> = {}): Posted {
	const uri = `at://${ME}/app.bsky.feed.post/${rkey}`;
	return {
		uri,
		cid: `bafy${rkey}`,
		url: `https://bsky.app/profile/${ME}/post/${rkey}`,
		record: {
			$type: 'app.bsky.feed.post' as const,
			text,
			createdAt: '2026-12-20T12:00:00.000Z',
			...extra
		}
	};
}

const replyTo = (parent: string, root = PARENT) => ({
	reply: { root: { uri: root, cid: 'bafyr' }, parent: { uri: parent, cid: 'bafyx' } }
});

const quoting = (uri: string) => ({
	embed: { $type: 'app.bsky.embed.record' as const, record: { uri, cid: 'bafyq' } }
});

function store(start: PostView[] = []) {
	const views = new Map<string, PostView | null>(start.map((v) => [v.uri, v]));
	const refreshed: string[][] = [];
	const s: Store = {
		get: (uri) => views.get(uri),
		put: (view) => void views.set(view.uri, view),
		patch: (uri, change) => {
			const view = views.get(uri);
			if (view) views.set(uri, change(view));
		},
		refresh: (uris) => void refreshed.push([...uris]),
		gone: (uri) => void views.set(uri, null)
	};
	const changes: Change[] = [];
	const into = {
		posts: s,
		timeline: (change: Change) => void changes.push(change),
		author: (did: string) => ({ did, handle: 'me.test' }),
		now: NOW
	};
	return { into, views, refreshed, changes };
}

const theirs = (uri: string, counts: Partial<PostView> = {}) =>
	({
		uri,
		cid: 'bafyp',
		author: { did: 'did:plc:them', handle: 'them.test' },
		record: { text: 'hello', createdAt: '2026-12-20T11:00:00.000Z' },
		indexedAt: '2026-12-20T11:00:00.000Z',
		replyCount: 2,
		quoteCount: 1,
		...counts
	}) satisfies PostView;

describe('takeSent', () => {
	it('shows a reply at once, counts it on its post, and reads it again', () => {
		const { into, views, refreshed } = store([theirs(PARENT)]);
		const reply = posted('3a', 'hi back', replyTo(PARENT));
		takeSent({ kind: 'posted', intent: { kind: 'reply', uri: PARENT }, posts: [reply] }, into);
		expect(views.get(PARENT)?.replyCount).toBe(3);
		expect(views.get(reply.uri)).toMatchObject({
			uri: reply.uri,
			cid: reply.cid,
			author: { did: ME, handle: 'me.test' },
			record: { text: 'hi back' },
			replyCount: 0
		});
		expect(refreshed).toEqual([[reply.uri]]);
	});

	it('puts what was posted into the timeline, as Jetstream would', () => {
		const { into, changes } = store();
		const post = posted('3a', 'hello');
		const reply = posted('3b', 'and you', replyTo(PARENT, OTHER));
		takeSent({ kind: 'posted', intent: { kind: 'new' }, posts: [post, reply] }, into);
		expect(changes).toEqual([
			{
				kind: 'post',
				uri: post.uri,
				did: ME,
				at: Date.parse('2026-12-20T12:00:00.000Z'),
				reply: null
			},
			{
				kind: 'post',
				uri: reply.uri,
				did: ME,
				at: Date.parse('2026-12-20T12:00:00.000Z'),
				reply: { parent: PARENT, root: OTHER }
			}
		]);
	});

	it('never puts a post in the timeline ahead of now, whatever its clock said', () => {
		const { into, changes } = store();
		const ahead = posted('3a', 'from the future', { createdAt: '2027-01-01T00:00:00.000Z' });
		takeSent({ kind: 'posted', intent: { kind: 'new' }, posts: [ahead] }, into);
		expect(changes[0]).toMatchObject({ at: NOW });
	});

	it('counts each post of a thread as a reply to the one before it', () => {
		const { into, views } = store([theirs(PARENT)]);
		const first = posted('3a', 'one', replyTo(PARENT));
		const second = posted('3b', 'two', replyTo(first.uri));
		takeSent(
			{ kind: 'posted', intent: { kind: 'reply', uri: PARENT }, posts: [first, second] },
			into
		);
		expect(views.get(PARENT)?.replyCount).toBe(3);
		expect(views.get(first.uri)?.replyCount).toBe(1);
		expect(views.get(second.uri)?.replyCount).toBe(0);
	});

	it('counts a quote on the post it quotes, from the record, however it was opened', () => {
		const { into, views } = store([theirs(PARENT), theirs(OTHER)]);
		// Opened as a new post, with the quoted post found from a pasted link.
		const quote = posted('3a', 'look', quoting(OTHER));
		takeSent({ kind: 'posted', intent: { kind: 'new' }, posts: [quote] }, into);
		expect(views.get(OTHER)?.quoteCount).toBe(2);
		expect(views.get(PARENT)?.quoteCount).toBe(1);
		expect(views.get(PARENT)?.replyCount).toBe(2);
	});

	it('reads a quote with pictures too', () => {
		expect(
			quotedBy({
				text: '',
				createdAt: '',
				embed: {
					$type: 'app.bsky.embed.recordWithMedia',
					record: { record: { uri: OTHER, cid: 'bafyq' } },
					media: { $type: 'app.bsky.embed.images', images: [] }
				}
			})
		).toBe(OTHER);
		expect(
			quotedBy({ text: '', createdAt: '', ...quoting('at://did:plc:x/app.bsky.feed.generator/f') })
		).toBeNull();
	});

	it('changes an edited post’s words and marks it edited', () => {
		const mine = { ...theirs(`at://${ME}/app.bsky.feed.post/3a`), cid: 'bafyold' };
		const { into, views, refreshed } = store([mine]);
		const record: Written = {
			$type: 'app.bsky.feed.post',
			text: 'better words',
			createdAt: mine.record.createdAt
		};
		takeSent({ kind: 'edited', post: { uri: mine.uri, cid: 'bafynew', url: '', record } }, into);
		expect(views.get(mine.uri)).toMatchObject({
			cid: 'bafynew',
			record: { text: 'better words' },
			editedAt: new Date(NOW).toISOString()
		});
		expect(refreshed).toEqual([[mine.uri]]);
	});

	it('takes a deleted post away, from the store and the timeline, and uncounts it', () => {
		const reply = posted('3a', 'oops', { ...replyTo(PARENT), ...quoting(OTHER) });
		const { into, views, changes } = store([theirs(PARENT), theirs(OTHER)]);
		takeSent({ kind: 'posted', intent: { kind: 'reply', uri: PARENT }, posts: [reply] }, into);
		changes.length = 0;
		takeSent({ kind: 'deleted', uris: [reply.uri] }, into);
		expect(views.get(reply.uri)).toBeNull();
		expect(views.get(PARENT)?.replyCount).toBe(2);
		expect(views.get(OTHER)?.quoteCount).toBe(1);
		expect(changes).toEqual([{ kind: 'delete', uri: reply.uri, at: NOW }]);
	});

	it('never counts below nothing', () => {
		const reply = posted('3a', 'oops', replyTo(PARENT));
		const { into, views } = store([
			theirs(PARENT, { replyCount: 0 }),
			{
				...theirs(reply.uri),
				record: reply.record
			}
		]);
		takeSent({ kind: 'deleted', uris: [reply.uri] }, into);
		expect(views.get(PARENT)?.replyCount).toBe(0);
	});

	it('deletes what it was never shown without counting anything', () => {
		const { into, views, changes } = store([theirs(PARENT)]);
		takeSent({ kind: 'deleted', uris: [`at://${ME}/app.bsky.feed.post/3z`] }, into);
		expect(views.get(PARENT)?.replyCount).toBe(2);
		expect(changes).toHaveLength(1);
	});
});
