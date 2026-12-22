import { describe, expect, it } from 'vitest';
import {
	readMessage,
	shownAsRepost,
	Timeline,
	toldAbove,
	type Change,
	type Filter
} from './timeline.ts';

const A = 'did:plc:alice';
const B = 'did:plc:bob';
const OUT = 'did:plc:stranger';
const cluster = new Set([A, B]);

const filter = (over: Partial<Filter> = {}): Filter => ({
	wants: (did) => cluster.has(did),
	inCluster: (did) => cluster.has(did),
	replies: 'cluster',
	...over
});

const post = (did: string, rkey: string, at: number, parent?: string): Change => ({
	kind: 'post',
	uri: `at://${did}/app.bsky.feed.post/${rkey}`,
	did,
	at,
	reply: parent ? { parent, root: parent } : null
});

const repost = (did: string, rkey: string, subject: string, at: number): Change => ({
	kind: 'repost',
	uri: `at://${did}/app.bsky.feed.repost/${rkey}`,
	did,
	subject,
	at
});

const message = (payload: Record<string, unknown>) => ({ $type: 'message', payload });

describe('readMessage', () => {
	const base = {
		$type: 'network.bsky.jetstream.subscribeEvents#commit',
		did: A,
		seq: 42,
		time: '2026-12-20T05:00:00.000Z',
		cid: 'bafy'
	};

	it('skips a post whose reply is a list, which says nothing of whom it answers', () => {
		const heard = readMessage(
			message({
				...base,
				operation: 'create',
				collection: 'app.bsky.feed.post',
				rkey: '3k1',
				record: { text: 'hi', createdAt: base.time, reply: [] }
			})
		);
		expect(heard.change).toBeNull();
	});

	it('takes a reply or a repost only of a post’s own address', () => {
		const heard = (collection: string, record: Record<string, unknown>) =>
			readMessage(
				message({
					...base,
					operation: 'create',
					collection,
					rkey: '3k1',
					record: { text: 'hi', createdAt: base.time, ...record }
				})
			).change;
		const answering = (uri: string) =>
			heard('app.bsky.feed.post', { reply: { parent: { uri }, root: { uri } } });
		const sharing = (uri: string) => heard('app.bsky.feed.repost', { subject: { uri } });

		expect(answering(`at://${B}/app.bsky.feed.post/a.b_c:d~1-2`)).toMatchObject({ kind: 'post' });
		expect(sharing(`at://did:web:example.com/app.bsky.feed.post/3j`)).toMatchObject({
			kind: 'repost'
		});
		for (const uri of [
			'nowhere',
			`at://${B}/app.bsky.feed.post/two words`,
			`at://${B}/app.bsky.feed.post/a%20b`,
			`at://${B}/app.bsky.feed.post/.`,
			`at://${B}/app.bsky.feed.post/${'a'.repeat(513)}`,
			`at://${B}:/app.bsky.feed.post/3j`,
			`at://did:web:${'a'.repeat(2100)}/app.bsky.feed.post/3j`,
			'at://bob.test/app.bsky.feed.post/3j',
			`at://${B}/app.bsky.feed.generator/3j`
		]) {
			expect(answering(uri), uri).toBeNull();
			expect(sharing(uri), uri).toBeNull();
		}
	});

	it('reads a post, a reply and a repost', () => {
		const made = readMessage(
			message({
				...base,
				operation: 'create',
				collection: 'app.bsky.feed.post',
				rkey: '3k1',
				record: { text: 'hi', createdAt: '2026-12-20T04:59:59.000Z' }
			})
		);
		expect(made.change).toEqual({
			kind: 'post',
			uri: `at://${A}/app.bsky.feed.post/3k1`,
			did: A,
			at: Date.parse('2026-12-20T04:59:59.000Z'),
			reply: null
		});
		expect(made.seq).toBe(42);
		expect(made.time).toBe(Date.parse(base.time));

		const reply = readMessage(
			message({
				...base,
				operation: 'create',
				collection: 'app.bsky.feed.post',
				rkey: '3k2',
				record: {
					text: 'yes',
					createdAt: base.time,
					reply: {
						parent: { uri: `at://${B}/app.bsky.feed.post/p`, cid: 'c' },
						root: { uri: `at://${B}/app.bsky.feed.post/r`, cid: 'c' }
					}
				}
			})
		);
		expect(reply.change).toMatchObject({
			reply: {
				parent: `at://${B}/app.bsky.feed.post/p`,
				root: `at://${B}/app.bsky.feed.post/r`
			}
		});

		const shared = readMessage(
			message({
				...base,
				operation: 'create',
				collection: 'app.bsky.feed.repost',
				rkey: '3k3',
				record: {
					createdAt: base.time,
					subject: { uri: `at://${B}/app.bsky.feed.post/3j`, cid: 'c' }
				}
			})
		);
		expect(shared.change).toMatchObject({
			kind: 'repost',
			subject: `at://${B}/app.bsky.feed.post/3j`
		});
	});

	it('sorts a post dated in the future by when the network saw it', () => {
		const read = readMessage(
			message({
				...base,
				operation: 'create',
				collection: 'app.bsky.feed.post',
				rkey: '3k1',
				record: { text: 'from the future', createdAt: '2030-01-01T00:00:00.000Z' }
			})
		);
		expect(read.change?.at).toBe(Date.parse(base.time));
	});

	it('leaves out posts and reposts dated more than a day before they arrived', () => {
		const post = (createdAt: string) =>
			readMessage(
				message({
					...base,
					operation: 'create',
					collection: 'app.bsky.feed.post',
					rkey: '3k1',
					record: { text: 'an old one, sent again', createdAt }
				})
			);
		expect(post('2023-01-19T05:18:06.910Z').change).toBeNull();
		expect(post('2026-12-19T04:59:00.000Z').change).toBeNull();
		// A few hours late (made offline, say) still counts, at its own date.
		expect(post('2026-12-19T23:00:00.000Z').change?.at).toBe(
			Date.parse('2026-12-19T23:00:00.000Z')
		);
		const repost = readMessage(
			message({
				...base,
				operation: 'create',
				collection: 'app.bsky.feed.repost',
				rkey: '3k9',
				record: {
					subject: { uri: `at://${A}/app.bsky.feed.post/3k1`, cid: 'c' },
					createdAt: '2024-05-01T00:00:00.000Z'
				}
			})
		);
		expect(repost.change).toBeNull();
		// The stream's place is still read, so the cursor moves on past them.
		expect(repost.seq).toBe(42);
	});

	it('reads an edit as the post being made, at the post’s own date', () => {
		const edit = (createdAt: string) =>
			readMessage(
				message({
					...base,
					operation: 'update',
					collection: 'app.bsky.feed.post',
					rkey: '3k1',
					record: { text: 'hi, spelt right', createdAt }
				})
			);
		expect(edit('2026-12-20T04:58:00.000Z').change).toEqual({
			kind: 'post',
			uri: `at://${A}/app.bsky.feed.post/3k1`,
			did: A,
			at: Date.parse('2026-12-20T04:58:00.000Z'),
			reply: null
		});
		// An old post edited now isn't news.
		expect(edit('2026-12-18T04:58:00.000Z').change).toBeNull();
	});

	it('reads a delete, and Jetstream’s notes about the stream', () => {
		const gone = readMessage(
			message({ ...base, operation: 'delete', collection: 'app.bsky.feed.post', rkey: '3k1' })
		);
		expect(gone.change).toMatchObject({ kind: 'delete', uri: `at://${A}/app.bsky.feed.post/3k1` });

		const info = readMessage(
			message({
				$type: 'network.bsky.jetstream.subscribeEvents#info',
				name: 'OutdatedCursor',
				message: 'requested timestamp cursor below retention floor'
			})
		);
		expect(info.info?.name).toBe('OutdatedCursor');
		expect(info.change).toBeNull();
	});

	it('skips what is not the shape its collection says, or not a post or repost', () => {
		for (const payload of [
			{
				...base,
				operation: 'create',
				collection: 'app.bsky.feed.post',
				rkey: 'x',
				record: { text: 5 }
			},
			{ ...base, operation: 'create', collection: 'app.bsky.feed.like', rkey: 'x', record: {} },
			{
				...base,
				operation: 'create',
				collection: 'app.bsky.feed.repost',
				rkey: 'x',
				record: { subject: { uri: 'at://x/app.bsky.feed.generator/y' } }
			},
			{
				...base,
				operation: 'create',
				collection: 'app.bsky.feed.post',
				rkey: 'x',
				record: { text: 'hi', reply: { parent: {} } }
			}
		])
			expect(readMessage(message(payload)).change, JSON.stringify(payload)).toBeNull();
		expect(readMessage(null).change).toBeNull();
		expect(readMessage({ payload: 'nope' }).change).toBeNull();
	});
});

describe('Timeline', () => {
	it('lists posts the latest first, and applies a change once however often it comes', () => {
		const t = new Timeline();
		const first = post(A, '1', 100);
		expect(t.apply(first)).toBe(true);
		expect(t.apply(first)).toBe(false);
		t.apply(post(B, '2', 200));
		expect(t.items(filter()).map((i) => i.uri)).toEqual([
			`at://${B}/app.bsky.feed.post/2`,
			`at://${A}/app.bsky.feed.post/1`
		]);
	});

	it('shows an edited post once, where it was posted, whether or not its making came too', () => {
		const from = (operation: string, time: string) =>
			readMessage(
				message({
					$type: 'network.bsky.jetstream.subscribeEvents#commit',
					did: A,
					time,
					operation,
					collection: 'app.bsky.feed.post',
					rkey: '1',
					record: { text: 'hi', createdAt: '2026-12-20T05:00:00.000Z' }
				})
			).change!;
		const made = from('create', '2026-12-20T05:00:01.000Z');
		const edited = from('update', '2026-12-20T05:01:30.000Z');

		const both = new Timeline();
		expect(both.apply(made)).toBe(true);
		expect(both.apply(edited)).toBe(false);
		const only = new Timeline();
		expect(only.apply(edited)).toBe(true);
		expect(only.items(filter())).toEqual(both.items(filter()));
		expect(only.items(filter())[0].at).toBe(Date.parse('2026-12-20T05:00:00.000Z'));

		const gone = new Timeline();
		gone.apply({ kind: 'delete', uri: made.uri, at: Date.parse('2026-12-20T05:02:00.000Z') });
		expect(gone.apply(edited)).toBe(false);
	});

	it('keeps a deleted post out, even when an earlier slice replays its making afterwards', () => {
		const t = new Timeline();
		const made = post(A, '1', 100);
		t.apply({ kind: 'delete', uri: made.uri, at: 300 });
		expect(t.apply(made)).toBe(false);
		expect(t.items(filter())).toEqual([]);
	});

	it('keeps replies to the cluster, and leaves out replies to strangers', () => {
		const t = new Timeline();
		t.apply(post(A, '1', 100, `at://${B}/app.bsky.feed.post/x`));
		t.apply(post(A, '2', 200, `at://${OUT}/app.bsky.feed.post/y`));
		expect(t.items(filter()).map((i) => i.uri)).toEqual([`at://${A}/app.bsky.feed.post/1`]);
		expect(t.items(filter({ replies: 'all' }))).toHaveLength(2);
		expect(t.items(filter({ replies: 'none' }))).toHaveLength(0);
		expect(t.items(filter())[0].parent).toBe(`at://${B}/app.bsky.feed.post/x`);
	});

	it('shows a post once, at its latest repost, with who reposted it', () => {
		const t = new Timeline();
		const original = `at://${OUT}/app.bsky.feed.post/z`;
		t.apply(repost(A, 'r1', original, 100));
		t.apply(repost(B, 'r2', original, 300));
		t.apply(post(B, '9', 200));
		const items = t.items(filter());
		expect(items.map((i) => i.uri)).toEqual([original, `at://${B}/app.bsky.feed.post/9`]);
		expect(items[0].reposters.map((r) => r.did)).toEqual([B, A]);
		expect(shownAsRepost(items[0])).toBe(true);
		expect(shownAsRepost(items[1])).toBe(false);
	});

	it('shows a post as a repost only when the repost came after it', () => {
		const t = new Timeline();
		const own = post(A, '1', 100);
		t.apply(own);
		t.apply(repost(B, 'r', own.uri, 150));
		expect(shownAsRepost(t.items(filter())[0])).toBe(true);

		const u = new Timeline();
		u.apply(repost(B, 'r', own.uri, 50));
		u.apply(own);
		expect(shownAsRepost(u.items(filter())[0])).toBe(false);
	});

	it('drops an undone repost, and reposts of a post deleted since', () => {
		const t = new Timeline();
		const own = post(A, '1', 100);
		const again = repost(B, 'r', own.uri, 150);
		t.apply(own);
		t.apply(again);
		t.apply({ kind: 'delete', uri: again.uri, at: 160 });
		expect(t.items(filter())[0].reposters).toEqual([]);
		t.apply(repost(B, 'r2', own.uri, 170));
		t.apply({ kind: 'delete', uri: own.uri, at: 180 });
		expect(t.items(filter())).toEqual([]);
	});

	it('lists only the accounts the filter wants', () => {
		const t = new Timeline();
		t.apply(post(A, '1', 100));
		t.apply(post(B, '2', 200));
		t.apply(repost(B, 'r', `at://${A}/app.bsky.feed.post/1`, 300));
		const onlyA = t.items(filter({ wants: (did) => did === A }));
		expect(onlyA).toHaveLength(1);
		expect(onlyA[0].reposters).toEqual([]);
		expect(onlyA[0].at).toBe(100);
	});
});

describe('toldAbove', () => {
	const uri = (did: string, rkey: string) => `at://${did}/app.bsky.feed.post/${rkey}`;
	const listed = (...changes: Change[]) => {
		const t = new Timeline();
		for (const change of changes) t.apply(change);
		return t.items(filter());
	};
	const all = () => true;

	it('names a post drawn above a newer reply to it', () => {
		const items = listed(post(A, '1', 100), post(B, '2', 200, uri(A, '1')), post(A, '3', 300));
		expect([...toldAbove(items, all)]).toEqual([uri(A, '1')]);
	});

	it('keeps a post whose only newer reply is hidden or gone', () => {
		const items = listed(post(A, '1', 100), post(B, '2', 200, uri(A, '1')));
		expect(toldAbove(items, (reply) => reply !== uri(B, '2')).size).toBe(0);
	});

	it('keeps the start of a longer conversation, since only the reply next to it is drawn above', () => {
		const items = listed(
			post(A, '1', 100),
			post(B, '2', 200, uri(A, '1')),
			post(A, '3', 300, uri(B, '2'))
		);
		expect([...toldAbove(items, all)]).toEqual([uri(B, '2')]);
	});

	it('keeps a post that shows as a repost', () => {
		const items = listed(
			post(A, '1', 100),
			repost(B, 'r', uri(A, '1'), 150),
			post(B, '2', 200, uri(A, '1'))
		);
		expect(toldAbove(items, all).size).toBe(0);
	});
});
