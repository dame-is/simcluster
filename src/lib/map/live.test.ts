import { describe, expect, it } from 'vitest';
import {
	agoShort,
	agoText,
	countHeard,
	interactionsOf,
	ledgerLines,
	LIVE_COLLECTIONS,
	liveChoiceOf,
	liveSentence,
	MARK_MS,
	marksNow,
	readLive,
	recentShown,
	spanText,
	streamText,
	type LiveHeard
} from './live.ts';

const A = 'did:plc:aaaa';
const B = 'did:plc:bbbb';
const C = 'did:plc:cccc';
const TIME = '2026-12-20T05:00:00.000Z';
const SEEN = Date.parse(TIME);

const commit = (fields: Record<string, unknown>) => ({
	$type: 'message',
	payload: {
		$type: 'network.bsky.jetstream.subscribeEvents#commit',
		did: A,
		seq: 42,
		time: TIME,
		rkey: '3mabc',
		operation: 'create',
		...fields
	}
});

const post = (record: Record<string, unknown>) =>
	commit({
		collection: 'app.bsky.feed.post',
		record: { $type: 'app.bsky.feed.post', text: 'hi', createdAt: TIME, ...record }
	});

const postBy = (did: string) => `at://${did}/app.bsky.feed.post/3mxyz`;

describe('what the live layer asks for', () => {
	it('asks for posts, likes, reposts and follows, and never blocks', () => {
		expect([...LIVE_COLLECTIONS].sort()).toEqual([
			'app.bsky.feed.like',
			'app.bsky.feed.post',
			'app.bsky.feed.repost',
			'app.bsky.graph.follow'
		]);
		expect(LIVE_COLLECTIONS.some((c) => c.includes('block'))).toBe(false);
	});

	it('takes a kind from the address only if the layer shows it', () => {
		expect(liveChoiceOf('likes')).toBe('likes');
		expect(liveChoiceOf('blocks')).toBe('all');
		expect(liveChoiceOf('')).toBe('all');
		expect(liveChoiceOf('nonsense')).toBe('all');
	});
});

describe('readLive', () => {
	it('reads a like, a repost and a follow as one interaction each, at the time Jetstream saw it', () => {
		const like = readLive(
			commit({
				collection: 'app.bsky.feed.like',
				record: { subject: { uri: postBy(B), cid: 'x' }, createdAt: TIME }
			})
		);
		expect(like.time).toBe(SEEN);
		expect(like.seq).toBe(42);
		expect(like.change).toEqual([
			{
				kind: 'likes',
				actor: A,
				subject: B,
				at: SEEN,
				uri: `at://${A}/app.bsky.feed.like/3mabc`
			}
		]);
		const repost = readLive(
			commit({
				collection: 'app.bsky.feed.repost',
				record: { subject: { uri: postBy(C) }, createdAt: TIME }
			})
		);
		expect(repost.change?.map((i) => [i.kind, i.subject])).toEqual([['reposts', C]]);
		const follow = readLive(
			commit({ collection: 'app.bsky.graph.follow', record: { subject: B, createdAt: TIME } })
		);
		expect(follow.change?.map((i) => [i.kind, i.subject])).toEqual([['follows', B]]);
	});

	it('splits a post the way the consumer does: reply, quote and each mention', () => {
		const heard = readLive(
			post({
				reply: { root: { uri: postBy(C) }, parent: { uri: postBy(B) } },
				embed: { $type: 'app.bsky.embed.record', record: { uri: postBy(C) } },
				facets: [
					{ features: [{ $type: 'app.bsky.richtext.facet#mention', did: C }] },
					{ features: [{ $type: 'app.bsky.richtext.facet#mention', did: C }] },
					{ features: [{ $type: 'app.bsky.richtext.facet#link', uri: 'https://x.test' }] }
				]
			})
		);
		expect(heard.change?.map((i) => [i.kind, i.subject])).toEqual([
			['replies', B],
			['quotes', C],
			['mentions', C]
		]);
	});

	it('reads a quote with media, and a post that only quotes', () => {
		const heard = readLive(
			post({
				embed: {
					$type: 'app.bsky.embed.recordWithMedia',
					record: { record: { uri: postBy(B) } },
					media: {}
				}
			})
		);
		expect(heard.change?.map((i) => [i.kind, i.subject])).toEqual([['quotes', B]]);
	});

	it('leaves out what is about oneself, plain posts, deletes and edits', () => {
		expect(
			readLive(post({ reply: { root: { uri: postBy(A) }, parent: { uri: postBy(A) } } })).change
		).toBeNull();
		expect(readLive(post({})).change).toBeNull();
		expect(
			readLive(commit({ collection: 'app.bsky.feed.like', operation: 'delete' })).change
		).toBeNull();
		expect(
			readLive(
				commit({
					collection: 'app.bsky.feed.like',
					operation: 'update',
					record: { subject: { uri: postBy(B) } }
				})
			).change
		).toBeNull();
	});

	it('leaves out blocks and other collections even if they arrive', () => {
		expect(
			readLive(
				commit({ collection: 'app.bsky.graph.block', record: { subject: B, createdAt: TIME } })
			).change
		).toBeNull();
		expect(interactionsOf('app.bsky.graph.block', { subject: B })).toEqual([]);
		expect(interactionsOf('app.bsky.graph.listitem', { subject: B })).toEqual([]);
	});

	it('skips an old record sent again, but not a new one dated a little early', () => {
		const old = readLive(
			commit({
				collection: 'app.bsky.feed.like',
				record: { subject: { uri: postBy(B) }, createdAt: '2026-12-18T04:00:00.000Z' }
			})
		);
		expect(old.change).toBeNull();
		expect(old.time).toBe(SEEN);
		const early = readLive(
			commit({
				collection: 'app.bsky.feed.like',
				record: { subject: { uri: postBy(B) }, createdAt: '2026-12-20T01:00:00.000Z' }
			})
		);
		expect(early.change).toHaveLength(1);
	});

	it('skips records whose subject is not an account', () => {
		const bad = (record: Record<string, unknown>, collection = 'app.bsky.feed.like') =>
			readLive(commit({ collection, record: { createdAt: TIME, ...record } })).change;
		expect(bad({ subject: { uri: 'https://example.com/post' } })).toBeNull();
		expect(bad({ subject: { uri: 'at://alice.test/app.bsky.feed.post/1' } })).toBeNull();
		expect(bad({ subject: 'not a did' }, 'app.bsky.graph.follow')).toBeNull();
		expect(bad({})).toBeNull();
	});

	it('passes on what Jetstream says about the stream, and ignores what is not a message', () => {
		const info = readLive({
			$type: 'message',
			payload: {
				$type: 'network.bsky.jetstream.subscribeEvents#info',
				name: 'OutdatedCursor',
				message: 'too old'
			}
		});
		expect(info.info).toEqual({ name: 'OutdatedCursor', message: 'too old' });
		expect(readLive(null)).toEqual({ change: null, time: null, seq: null, info: null });
		expect(readLive({ payload: 'x' }).change).toBeNull();
		expect(readLive(commit({ did: 'nobody', collection: 'app.bsky.feed.like' })).change).toBeNull();
	});
});

const heard = (
	id: number,
	kind: LiveHeard['kind'],
	actor: string,
	subject: string,
	at: number
): LiveHeard => ({
	id,
	kind,
	actor,
	subject,
	at,
	heard: at,
	uri: `at://${actor}/x/${id}`
});

describe('the marks and the list', () => {
	const now = 100_000;
	const list = [
		heard(1, 'likes', A, B, now - MARK_MS - 1),
		heard(2, 'replies', B, C, now - 4000),
		heard(3, 'likes', C, A, now - 2000),
		heard(4, 'follows', A, C, now - 10)
	];

	it('draws what was heard in the last few seconds, oldest first', () => {
		expect(marksNow(list, now, 'all', null).map((h) => h.id)).toEqual([2, 3, 4]);
	});

	it('narrows to the kind chosen and the account picked', () => {
		expect(marksNow(list, now, 'likes', null).map((h) => h.id)).toEqual([3]);
		expect(marksNow(list, now, 'all', B).map((h) => h.id)).toEqual([2]);
		expect(marksNow(list, now, 'all', A).map((h) => h.id)).toEqual([3, 4]);
	});

	it('draws only the latest of a burst', () => {
		expect(marksNow(list, now, 'all', null, 2).map((h) => h.id)).toEqual([3, 4]);
	});

	it('lists the latest, newest first, however long ago', () => {
		expect(recentShown(list, 'all', null).map((h) => h.id)).toEqual([4, 3, 2, 1]);
		expect(recentShown(list, 'likes', null).map((h) => h.id)).toEqual([3, 1]);
		expect(recentShown(list, 'all', null, 1).map((h) => h.id)).toEqual([4]);
	});
});

describe('countHeard', () => {
	const groups: Record<string, number> = { [A]: 0, [B]: 0, [C]: 1 };
	const groupOf = (did: string) => groups[did] ?? -1;
	const list = [
		heard(1, 'likes', A, B, 0),
		heard(2, 'likes', A, C, 0),
		heard(3, 'replies', C, B, 0),
		heard(4, 'follows', B, 'did:plc:nowhere', 0)
	];

	it('counts by kind, and between communities or inside one', () => {
		const counts = countHeard(list, groupOf, 'all', null);
		expect(counts.kinds).toEqual({
			replies: 1,
			quotes: 0,
			mentions: 0,
			reposts: 0,
			likes: 2,
			follows: 1
		});
		expect(counts.inside).toBe(1);
		expect(counts.between).toBe(2);
	});

	it('narrows the crossings to the kind chosen, and everything to the account picked', () => {
		const likes = countHeard(list, groupOf, 'likes', null);
		expect([likes.inside, likes.between]).toEqual([1, 1]);
		expect(likes.kinds.replies).toBe(1);
		const c = countHeard(list, groupOf, 'all', C);
		expect(c.kinds.likes).toBe(1);
		expect(c.kinds.follows).toBe(0);
		expect([c.inside, c.between]).toEqual([0, 2]);
	});
});

describe('the ledger on the map', () => {
	const D = 'did:plc:dddd';
	const groups: Record<string, number> = { [A]: 0, [B]: 0, [C]: 1, [D]: 2 };
	const groupOf = (did: string) => groups[did] ?? -1;
	const list = [
		heard(1, 'likes', A, C, 1000),
		heard(2, 'likes', B, C, 2000),
		heard(3, 'replies', C, D, 3000),
		heard(4, 'likes', A, B, 4000),
		heard(5, 'likes', B, A, 5000),
		heard(6, 'follows', D, 'did:plc:nowhere', 6000),
		heard(7, 'likes', A, B, 7000)
	];

	it('tells interactions by community, oldest first, folding a run of one kind between the same two', () => {
		expect(ledgerLines(list, groupOf, 'all', null)).toEqual([
			{ key: 1, kind: 'likes', from: 0, to: 1, count: 2, heard: 2000 },
			{ key: 3, kind: 'replies', from: 1, to: 2, count: 1, heard: 3000 },
			{ key: 4, kind: 'likes', from: 0, to: 0, count: 3, heard: 7000 }
		]);
	});

	it('says nothing of an account and keeps no DID', () => {
		for (const line of ledgerLines(list, groupOf, 'all', null))
			expect(JSON.stringify(line)).not.toContain('did:');
	});

	it('keeps a line in its place as more join it, and starts a new one for anything else', () => {
		const more = [...list, heard(8, 'likes', B, B, 8000)];
		expect(ledgerLines(more, groupOf, 'all', null).at(-1)).toEqual({
			key: 4,
			kind: 'likes',
			from: 0,
			to: 0,
			count: 4,
			heard: 8000
		});
		const other = [...list, heard(8, 'reposts', B, B, 8000)];
		expect(ledgerLines(other, groupOf, 'all', null).map((l) => l.key)).toEqual([1, 3, 4, 8]);
	});

	it('keeps only the latest lines, each whole', () => {
		expect(ledgerLines(list, groupOf, 'all', null, 2)).toEqual([
			{ key: 3, kind: 'replies', from: 1, to: 2, count: 1, heard: 3000 },
			{ key: 4, kind: 'likes', from: 0, to: 0, count: 3, heard: 7000 }
		]);
	});

	it('narrows to the kind chosen and the account picked', () => {
		expect(
			ledgerLines(list, groupOf, 'likes', null).map((l) => [l.key, l.from, l.to, l.count])
		).toEqual([
			[1, 0, 1, 2],
			[4, 0, 0, 3]
		]);
		expect(ledgerLines(list, groupOf, 'all', C).map((l) => [l.key, l.kind, l.count])).toEqual([
			[1, 'likes', 2],
			[3, 'replies', 1]
		]);
	});

	it('folds across what the kind chosen leaves out', () => {
		const between = [
			heard(1, 'likes', A, C, 0),
			heard(2, 'replies', C, A, 0),
			heard(3, 'likes', B, C, 0)
		];
		expect(ledgerLines(between, groupOf, 'likes', null).map((l) => l.count)).toEqual([2]);
		expect(ledgerLines(between, groupOf, 'all', null).map((l) => l.count)).toEqual([1, 1, 1]);
	});

	it('is empty until something is heard', () => {
		expect(ledgerLines([], groupOf, 'all', null)).toEqual([]);
	});
});

describe('words', () => {
	it('says an interaction', () => {
		expect(liveSentence({ kind: 'replies' }, 'alice.test', 'bob.test')).toBe(
			'alice.test replied to bob.test'
		);
		expect(liveSentence({ kind: 'likes' }, 'a', 'b')).toBe('a liked b');
	});

	it('says how long ago', () => {
		expect(agoText(0)).toBe('just now');
		expect(agoText(-500)).toBe('just now');
		expect(agoText(12_400)).toBe('12 s ago');
		expect(agoText(3 * 60_000 + 5000)).toBe('3 min ago');
		expect(agoText(2 * 3_600_000)).toBe('2 h ago');
		expect(agoShort(3000)).toBe('now');
		expect(agoShort(12_400)).toBe('12 s');
		expect(agoShort(3 * 60_000 + 5000)).toBe('3 min');
		expect(agoShort(2 * 3_600_000)).toBe('2 h');
	});

	it('says how long the page has listened', () => {
		expect(spanText(30_000)).toBe('under a minute');
		expect(spanText(60_000)).toBe('a minute');
		expect(spanText(25 * 60_000)).toBe('25 minutes');
		expect(spanText(60 * 60_000)).toBe('an hour');
		expect(spanText(61 * 60_000)).toBe('an hour and a minute');
		expect(spanText(135 * 60_000)).toBe('2 hours and 15 minutes');
	});

	it('says where the listening stands', () => {
		expect(streamText('connecting', 0, false)).toBe('Connecting to Jetstream…');
		expect(streamText('trouble', 90_000, false)).toBe(
			'Can’t reach Jetstream just now. Trying again.'
		);
		expect(streamText('live', 3 * 60_000, false)).toBe('Listening for 3 minutes.');
		expect(streamText('live', 3 * 60_000, true)).toBe(
			'Listening: 3 minutes in all, not counting time paused or out of sight.'
		);
		expect(streamText('paused', 60_000, true)).toBe('Paused after listening for a minute.');
		expect(streamText('off', 60_000, true)).toBe('Paused while the page is out of sight.');
	});
});
