import { describe, expect, it } from 'vitest';
import type { Db } from '#lib/data/types.ts';
import { groupNotes } from '#lib/notifications/group.ts';
import { newsRoom, relayItems, type Written } from './relay.ts';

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
			channel: 'polls',
			parent: `${BO}/3lbcdefghij2a`
		};
		const path = '/chat?channel=polls#line-did_plc_ada~3lbcdefghij2b';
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

	it('tells whoever’s answer or reply is answered in Icebreakers, as the bell does', () => {
		const answers = [{ id: `${BO}/today`, prompt: 'p1', text: 'Tea', by: by(BO), at: now - 9000 }];
		const theirs = {
			id: `${CY}/3lbcdefghij2a`,
			answer: `${BO}/today`,
			body: 'coffee',
			parent: null,
			by: by(CY),
			at: now - 5000
		};
		const reply: Written = {
			kind: 'answer-reply',
			id: `${ADA}/3lbcdefghij2b`,
			answer: `${BO}/today`,
			body: 'both',
			parent: theirs.id
		};
		const known = { answers, answerReplies: [theirs] } as unknown as Partial<Db>;
		const told = relayItems(reply, db(known), members, ADA);
		expect(told.map((i) => [i.to, i.why, i.room])).toEqual([
			[CY, 'reply', 'icebreakers'],
			[BO, 'answer-reply', 'icebreakers']
		]);
		const { kind: _, ...written } = reply;
		const after = db({
			...known,
			answerReplies: [theirs, { ...written, by: by(ADA), at: now - 1000 }]
		} as unknown as Partial<Db>);
		for (const item of told) {
			const bell = groupNotes(after, item.to, { now }).filter((n) => n.who[0]?.id === ADA);
			expect(bell.map((n) => n.href)).toEqual([item.path]);
		}
		// A mention comes first, and an answer that has gone tells nobody.
		const named = relayItems({ ...reply, body: 'hm @bo.bsky.social' }, db(known), members, ADA);
		expect(named.map((i) => [i.to, i.why])).toEqual([
			[BO, 'mention'],
			[CY, 'reply']
		]);
		expect(relayItems(reply, db(), members, ADA)).toEqual([]);
	});

	it('knows which room anything is new in', () => {
		const score: Written = { kind: 'other', id: `${ADA}/s1`, room: 'arcade' };
		expect(newsRoom(score)).toBe('arcade');
		expect(relayItems(score, db(), members, ADA)).toEqual([]);
		const comment: Written = { kind: 'comment', id: `${ADA}/c1`, poll: 'x', body: 'y' };
		expect(newsRoom(comment)).toBe('polls');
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
				channel: 'polls',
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
