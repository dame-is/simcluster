import { describe, expect, it } from 'vitest';
import type { Db } from '#lib/data/types.ts';
import { groupNotes } from '#lib/notifications/group.ts';
import { relayItems, type Written } from './relay.ts';

const ADA = 'did:plc:ada';
const BO = 'did:plc:bo';
const CY = 'did:plc:cy';
const members = [
	{ did: ADA, handle: 'ada.example.com' },
	{ did: BO, handle: 'bo.bsky.social' },
	{ did: CY, handle: 'cy.example.org' },
	{ did: 'did:plc:nohandle' }
];
const by = (id: string) => ({ id, name: id.slice(8) });
const now = Date.UTC(2026, 11, 21, 12);

function db(over: Partial<Db> = {}): Db {
	return {
		v: 1,
		messages: [],
		threads: [],
		replies: [],
		experiments: [],
		scores: [],
		answers: [],
		answerReplies: [],
		questions: [],
		polls: [],
		comments: [],
		drawings: [],
		notes: [],
		reactions: [],
		...over
	};
}

describe('who a write in the rooms tells', () => {
	it('tells the people a chat line calls or mentions, and never the writer', () => {
		const line: Written = {
			kind: 'message',
			id: `${ADA}/3lbcdefghij2a`,
			text: 'hey @@bo.bsky.social and @cy.example.org, and me @ada.example.com',
			channel: 'chat',
			parent: null
		};
		const path = '/chat#line-did_plc_ada~3lbcdefghij2a';
		expect(relayItems(line, db(), members, ADA)).toEqual([
			{ ref: line.id, to: BO, why: 'call', room: 'chat', path },
			{ ref: line.id, to: CY, why: 'mention', room: 'chat', path }
		]);
	});

	it('opens a line on itself in its own channel, and tells whose line it answers', () => {
		const line: Written = {
			kind: 'message',
			id: `${ADA}/3lbcdefghij2b`,
			text: 'yes, and @cy.example.org too',
			channel: 'forum',
			parent: `${BO}/3lbcdefghij2a`
		};
		const path = '/chat?channel=forum#line-did_plc_ada~3lbcdefghij2b';
		expect(relayItems(line, db(), members, ADA)).toEqual([
			{ ref: line.id, to: CY, why: 'mention', room: 'chat', path },
			{ ref: line.id, to: BO, why: 'reply', room: 'chat', path }
		]);
		// A mention comes first, and nobody is told twice; answering yourself tells nobody.
		const both: Written = { ...line, text: 'right, @bo.bsky.social?' };
		expect(relayItems(both, db(), members, ADA).map((i) => [i.to, i.why])).toEqual([
			[BO, 'mention']
		]);
		const own: Written = { ...line, text: 'and another thing', parent: `${ADA}/3lbcdefghij29` };
		expect(relayItems(own, db(), members, ADA)).toEqual([]);
	});

	it('tells nobody about a handle that isn’t a member’s, or an email address', () => {
		const line: Written = {
			kind: 'message',
			id: `${ADA}/3lbcdefghij2a`,
			text: 'write to me@bo.bsky.social or @stranger.example.net',
			channel: 'chat',
			parent: null
		};
		expect(relayItems(line, db(), members, ADA)).toEqual([]);
	});

	it('tells whoever a reply answers, and whose thread it is, a mention coming first', () => {
		const threads = [{ id: `${BO}/t1`, title: 'Plans', body: '', by: by(BO), at: now - 5000 }];
		const replies = [
			{ id: `${CY}/r1`, thread: `${BO}/t1`, parent: null, body: 'yes', by: by(CY), at: now - 4000 }
		];
		const answer: Written = {
			kind: 'reply',
			id: `${ADA}/r2`,
			thread: `${BO}/t1`,
			parent: `${CY}/r1`,
			body: 'agreed'
		};
		const items = relayItems(answer, db({ threads, replies }), members, ADA);
		expect(items.map((i) => [i.to, i.why])).toEqual([
			[CY, 'reply'],
			[BO, 'thread-reply']
		]);
		expect(items[0].path).toBe(
			`/forum?thread=${encodeURIComponent(`${BO}/t1`)}#${items[0].path.split('#')[1]}`
		);

		const mentioning: Written = { ...answer, body: '@bo.bsky.social what do you think' };
		expect(
			relayItems(mentioning, db({ threads, replies }), members, ADA).map((i) => [i.to, i.why])
		).toEqual([
			[BO, 'mention'],
			[CY, 'reply']
		]);
	});

	it('tells a poll’s author about a comment on it', () => {
		const polls = [
			{
				id: `${CY}/p1`,
				question: 'Lunch?',
				options: ['yes', 'no'],
				method: 'single',
				results: 'always',
				closes: null,
				by: by(CY),
				at: now - 1000,
				votes: []
			}
		] as unknown as Db['polls'];
		const comment: Written = { kind: 'comment', id: `${ADA}/c1`, poll: `${CY}/p1`, body: 'tacos' };
		expect(relayItems(comment, db({ polls }), members, ADA)).toEqual([
			{
				ref: comment.id,
				to: CY,
				why: 'comment',
				room: 'polls',
				path: `/polls?poll=${encodeURIComponent(`${CY}/p1`)}`
			}
		]);
	});

	it('tells a mention in a new thread’s title or words', () => {
		const thread: Written = {
			kind: 'thread',
			id: `${ADA}/t9`,
			title: 'For @cy.example.org',
			body: ''
		};
		expect(relayItems(thread, db(), members, ADA).map((i) => [i.to, i.why, i.room])).toEqual([
			[CY, 'mention', 'forum']
		]);
	});

	it('agrees with the bell about a line: each person told is told the same there', () => {
		const lines: Written[] = [
			{
				kind: 'message',
				id: `${ADA}/3lbcdefghij2a`,
				text: 'ping @bo.bsky.social, (@@cy.example.org) and @ada.example.com.',
				channel: 'chat',
				parent: null
			},
			{
				kind: 'message',
				id: `${ADA}/3lbcdefghij2b`,
				text: 'that was a good one',
				channel: 'forum',
				parent: `${CY}/3lbcdefghij29`
			}
		];
		for (const line of lines) {
			if (line.kind !== 'message') continue;
			const told = relayItems(line, db(), members, ADA);
			const message = { ...line, by: by(ADA), at: now - 1000, parent: line.parent ?? undefined };
			const rooms = db({ messages: [message] });
			for (const m of members.filter((m) => m.handle && m.did !== ADA)) {
				const bell = groupNotes(rooms, m.did, { now, handle: m.handle }).filter(
					(n) => n.room === line.channel
				);
				const item = told.find((i) => i.to === m.did);
				expect(item !== undefined, `${line.id} ${m.did}`).toBe(bell.length > 0);
				if (item) expect(item.path).toBe(bell[0].href);
			}
		}
	});
});
