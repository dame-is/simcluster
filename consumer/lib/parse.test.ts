import { describe as group, expect, it } from 'vitest';
import { describe, microsOf, partsOf, readMessage, storedRowOf } from './parse.ts';

const ALICE = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa';
const BOB = 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb';
const CARA = 'did:web:cara.example.com';

const commit = (payload: Record<string, unknown>) => ({
	$type: 'message',
	payload: {
		$type: 'network.bsky.jetstream.subscribeEvents#commit',
		did: ALICE,
		rev: '3n4yjxqwfsq2h',
		seq: 29015840945,
		time: '2026-12-19T03:11:35.293708Z',
		...payload
	}
});

group('microsOf', () => {
	it('keeps all six decimal places', () => {
		expect(microsOf('2026-12-19T03:11:35.293708Z')).toBe(
			Date.parse('2026-12-19T03:11:35Z') * 1000 + 293708
		);
	});
	it('reads fewer places, none, and offsets', () => {
		expect(microsOf('2026-12-19T03:11:35.2Z')).toBe(
			Date.parse('2026-12-19T03:11:35Z') * 1000 + 200000
		);
		expect(microsOf('2026-12-19T03:11:35Z')).toBe(Date.parse('2026-12-19T03:11:35Z') * 1000);
		expect(microsOf('2026-12-19T05:11:35.000001+02:00')).toBe(
			Date.parse('2026-12-19T03:11:35Z') * 1000 + 1
		);
	});
	it('is NaN for anything else', () => {
		expect(microsOf('yesterday')).toBeNaN();
		expect(microsOf(12)).toBeNaN();
	});
});

group('partsOf', () => {
	it('reads the author and collection of an at:// address', () => {
		expect(partsOf(`at://${BOB}/app.bsky.feed.post/3abc`)).toEqual({
			did: BOB,
			collection: 'app.bsky.feed.post'
		});
	});
	it('needs a DID, not a handle', () => {
		expect(partsOf('at://bob.example.com/app.bsky.feed.post/3abc')).toBeNull();
		expect(partsOf('https://bsky.app/profile/bob')).toBeNull();
	});
});

group('describe', () => {
	it('a like and a repost are about the post’s author', () => {
		const record = {
			subject: { uri: `at://${BOB}/app.bsky.feed.post/1`, cid: 'x' },
			createdAt: 'x'
		};
		expect(describe(ALICE, 'app.bsky.feed.like', 'create', record)).toMatchObject({
			kind: 'like',
			subject: BOB
		});
		expect(describe(ALICE, 'app.bsky.feed.repost', 'create', record)).toMatchObject({
			kind: 'repost',
			subject: BOB
		});
	});

	it('a reply is about the post it answers, and keeps a quote and mentions beside it', () => {
		const record = {
			text: 'hi',
			reply: {
				parent: { uri: `at://${BOB}/app.bsky.feed.post/2` },
				root: { uri: `at://${BOB}/app.bsky.feed.post/1` }
			},
			embed: {
				$type: 'app.bsky.embed.recordWithMedia',
				record: { record: { uri: `at://${CARA}/app.bsky.feed.post/9` } },
				media: {}
			},
			facets: [
				{ features: [{ $type: 'app.bsky.richtext.facet#mention', did: CARA }] },
				{ features: [{ $type: 'app.bsky.richtext.facet#mention', did: ALICE }] },
				{ features: [{ $type: 'app.bsky.richtext.facet#link', uri: 'https://x' }] },
				{ features: [{ $type: 'app.bsky.richtext.facet#mention', did: CARA }] }
			]
		};
		expect(describe(ALICE, 'app.bsky.feed.post', 'create', record)).toEqual({
			kind: 'reply',
			subject: BOB,
			quoted: CARA,
			mentions: [CARA]
		});
	});

	it('a quote that is not a reply has the quoted author as its subject', () => {
		const record = {
			text: 'look',
			embed: { $type: 'app.bsky.embed.record', record: { uri: `at://${BOB}/app.bsky.feed.post/1` } }
		};
		expect(describe(ALICE, 'app.bsky.feed.post', 'create', record)).toEqual({
			kind: 'quote',
			subject: BOB,
			quoted: null,
			mentions: null
		});
	});

	it('embedding a feed or a list is not a quote', () => {
		const record = {
			text: 'my feed',
			embed: {
				$type: 'app.bsky.embed.record',
				record: { uri: `at://${BOB}/app.bsky.feed.generator/cats` }
			}
		};
		expect(describe(ALICE, 'app.bsky.feed.post', 'create', record)).toMatchObject({
			kind: 'post',
			subject: null
		});
	});

	it('a follow, block or list item names the account', () => {
		expect(describe(ALICE, 'app.bsky.graph.follow', 'create', { subject: BOB })).toMatchObject({
			kind: 'follow',
			subject: BOB
		});
		expect(describe(ALICE, 'app.bsky.graph.block', 'create', { subject: BOB })).toMatchObject({
			kind: 'block',
			subject: BOB
		});
		expect(
			describe(ALICE, 'app.bsky.graph.listitem', 'create', { subject: BOB, list: 'at://x' })
		).toMatchObject({
			kind: 'listitem',
			subject: BOB
		});
		expect(
			describe(ALICE, 'app.bsky.graph.follow', 'create', { subject: 'bob.example.com' })
		).toMatchObject({
			subject: null
		});
	});

	it('names deletes by what they undo, and other apps’ records as other', () => {
		expect(describe(ALICE, 'app.bsky.graph.follow', 'delete', null).kind).toBe('unfollow');
		expect(describe(ALICE, 'app.bsky.feed.like', 'delete', null).kind).toBe('unlike');
		expect(describe(ALICE, 'app.bsky.feed.post', 'delete', null).kind).toBe('unpost');
		expect(describe(ALICE, 'fm.teal.alpha.feed.play', 'delete', null).kind).toBe('delete');
		expect(describe(ALICE, 'fm.teal.alpha.feed.play', 'create', { createdAt: 'x' }).kind).toBe(
			'other'
		);
		expect(describe(ALICE, 'app.bsky.actor.profile', 'update', {}).kind).toBe('update');
	});
});

group('readMessage', () => {
	it('reads a commit as a row with Jetstream’s time', () => {
		const m = readMessage(
			commit({
				collection: 'app.bsky.graph.follow',
				rkey: '3n4yjxqw7xa2h',
				operation: 'create',
				record: {
					$type: 'app.bsky.graph.follow',
					createdAt: '2026-12-19T03:11:36.066Z',
					subject: BOB
				}
			})
		);
		expect(m.type).toBe('commit');
		if (m.type !== 'commit') return;
		expect(m.seq).toBe(29015840945);
		expect(m.us).toBe(Date.parse('2026-12-19T03:11:35Z') * 1000 + 293708);
		expect(m.row).toEqual({
			at: '2026-12-19T03:11:35.293708Z',
			made: '2026-12-19T03:11:36.066Z',
			actor: ALICE,
			collection: 'app.bsky.graph.follow',
			rkey: '3n4yjxqw7xa2h',
			op: 'create',
			kind: 'follow',
			subject: BOB,
			quoted: null,
			mentions: null,
			rev: '3n4yjxqwfsq2h',
			late: false
		});
	});

	it('marks an old record sent again as late', () => {
		const m = readMessage(
			commit({
				collection: 'app.bsky.feed.post',
				rkey: 'old',
				operation: 'create',
				record: { text: 'from 2023', createdAt: '2023-01-01T00:00:00Z' }
			})
		);
		expect(m.type === 'commit' && m.row.late).toBe(true);
	});

	it('a post dated in the future is not late', () => {
		const m = readMessage(
			commit({
				collection: 'app.bsky.feed.post',
				rkey: 'f',
				operation: 'create',
				record: { text: 'x', createdAt: '2030-01-01T00:00:00Z' }
			})
		);
		expect(m.type === 'commit' && m.row.late).toBe(false);
	});

	it('keeps a date only from the years Postgres can store', () => {
		const madeAt = (createdAt: string) => {
			const m = readMessage(
				commit({
					collection: 'app.bsky.graph.follow',
					rkey: 'f',
					operation: 'create',
					record: { subject: BOB, createdAt }
				})
			);
			return m.type === 'commit' && m.row.made;
		};
		for (const outside of [
			'+275760-01-01T00:00:00Z',
			'Sat, 01 Jan 12000 00:00:00 GMT',
			'0000-01-01T00:00:00Z',
			'0001-01-01T00:00:00+14:00'
		]) {
			expect(Date.parse(outside), outside).not.toBeNaN();
			expect(madeAt(outside), outside).toBeNull();
		}
		expect(madeAt('0001-01-01T00:00:00Z')).toBe('0001-01-01T00:00:00.000Z');
		expect(madeAt('9999-12-31T23:59:59.999Z')).toBe('9999-12-31T23:59:59.999Z');
	});

	it('reads a delete, which has no record', () => {
		const m = readMessage(
			commit({ collection: 'app.bsky.feed.like', rkey: '3abc', operation: 'delete' })
		);
		expect(m.type === 'commit' && m.row).toMatchObject({
			op: 'delete',
			kind: 'unlike',
			subject: null,
			made: null
		});
	});

	it('reads account and identity events', () => {
		const account = readMessage({
			$type: 'message',
			payload: {
				$type: 'network.bsky.jetstream.subscribeEvents#account',
				account: {
					active: false,
					did: BOB,
					seq: 1,
					status: 'deactivated',
					time: '2026-12-20T16:02:13.888Z'
				},
				did: BOB,
				seq: 29096892897,
				time: '2026-12-20T16:02:14.136619Z'
			}
		});
		expect(account).toMatchObject({
			type: 'account',
			did: BOB,
			active: false,
			status: 'deactivated'
		});
		const identity = readMessage({
			$type: 'message',
			payload: {
				$type: 'network.bsky.jetstream.subscribeEvents#identity',
				did: BOB,
				identity: { did: BOB, seq: 1, time: '2026-12-20T16:02:12.223Z' },
				seq: 29096892197,
				time: '2026-12-20T16:02:12.609065Z'
			}
		});
		expect(identity).toMatchObject({ type: 'identity', did: BOB });
	});

	it('reads info messages', () => {
		const m = readMessage({
			$type: 'message',
			payload: {
				$type: 'network.bsky.jetstream.subscribeEvents#info',
				name: 'OutdatedCursor',
				message: 'requested timestamp cursor below retention floor; starting at seq 29015840941'
			}
		});
		expect(m).toEqual({
			type: 'info',
			name: 'OutdatedCursor',
			message: 'requested timestamp cursor below retention floor; starting at seq 29015840941'
		});
	});

	it('skips what it can’t read, keeping the time where there is one', () => {
		expect(readMessage(null)).toEqual({ type: 'skip', us: null, seq: null });
		expect(
			readMessage(commit({ did: 'not a did', collection: 'x', rkey: 'y', operation: 'create' }))
		).toMatchObject({
			type: 'skip',
			seq: 29015840945
		});
		expect(readMessage(commit({ collection: 'x', rkey: 'y', operation: 'resync' })).type).toBe(
			'skip'
		);
	});
});

group('storedRowOf', () => {
	it('dates a record from a repo by its createdAt', () => {
		const row = storedRowOf(ALICE, 'app.bsky.feed.like', '3abc', {
			subject: { uri: `at://${BOB}/app.bsky.feed.post/1` },
			createdAt: '2026-12-15T10:00:00Z'
		});
		expect(row).toMatchObject({
			at: '2026-12-15T10:00:00.000Z',
			kind: 'like',
			subject: BOB,
			late: false,
			op: 'create'
		});
	});
	it('counts a future date as now, and needs a date', () => {
		const now = Date.parse('2026-12-20T00:00:00Z');
		expect(
			storedRowOf(
				ALICE,
				'app.bsky.feed.post',
				'x',
				{ text: 'x', createdAt: '2031-01-01T00:00:00Z' },
				now
			)?.at
		).toBe('2026-12-20T00:00:00.000Z');
		expect(storedRowOf(ALICE, 'app.bsky.feed.post', 'x', { text: 'x' })).toBeNull();
	});
});
