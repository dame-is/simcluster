import { describe, expect, it } from 'vitest';
import type { Db, Poll } from '#lib/data/types.ts';
import { groupNotes, mentions, WINDOW_MS } from './group.ts';
import {
	dayKey,
	fromCluster,
	isNewSince,
	shows,
	snippet,
	together,
	unread,
	whoLine,
	type Note
} from './notes.ts';

const ME = 'did:plc:me';
const ADA = { id: 'did:plc:ada', name: 'Ada' };
const BO = { id: 'did:plc:bo', name: 'Bo' };
const CY = { id: 'did:plc:cy', name: 'Cy' };
const YOU = { id: ME, name: 'You' };

/** Noon UTC on 20 December 2026; the tests gather by UTC days. */
const NOW = Date.parse('2026-12-20T12:00:00Z');
const H = 3_600_000;
const DAY = 24 * H;

const empty = (): Db => ({
	v: 1,
	messages: [],
	threads: [],
	replies: [],
	scores: [],
	answers: [],
	questions: [],
	polls: [],
	comments: [],
	answerReplies: [],
	drawings: [],
	notes: [],
	reactions: [],
	pokes: []
});

const notes = (db: Db, handle?: string) =>
	groupNotes(db, ME, {
		now: NOW,
		handle,
		offset: 0,
		nameOf: (did) => ({ [ADA.id]: 'Ada', [BO.id]: 'Bo', [CY.id]: 'Cy' })[did] ?? did
	});

const kinds = (list: Note[]) => list.map((n) => n.kind);

const poll = (over: Partial<Poll> = {}): Poll => ({
	id: `${ME}/poll1`,
	question: 'Tea or coffee?',
	options: ['Tea', 'Coffee'],
	method: 'single',
	results: 'voters',
	closes: null,
	by: YOU,
	at: NOW - 10 * H,
	votes: [],
	...over
});

describe('the forum', () => {
	const db = empty();
	db.threads.push(
		{ id: `${ME}/t1`, title: 'My thread', body: 'Mine', by: YOU, at: NOW - 30 * H },
		{ id: `${ADA.id}/t2`, title: 'Ada’s thread', body: 'Hers', by: ADA, at: NOW - 30 * H }
	);
	db.replies.push(
		{ id: 'r1', thread: `${ME}/t1`, parent: null, body: 'First', by: ADA, at: NOW - 3 * H },
		{ id: 'r2', thread: `${ME}/t1`, parent: null, body: 'Second', by: BO, at: NOW - 2 * H },
		{ id: 'r3', thread: `${ME}/t1`, parent: null, body: 'Again', by: ADA, at: NOW - 1 * H },
		{ id: 'r4', thread: `${ME}/t1`, parent: null, body: 'My own', by: YOU, at: NOW - 1 * H },
		// In Ada's thread: Bo before I replied, then me, then Cy.
		{ id: 'r5', thread: `${ADA.id}/t2`, parent: null, body: 'Before', by: BO, at: NOW - 6 * H },
		{ id: 'r6', thread: `${ADA.id}/t2`, parent: null, body: 'Me', by: YOU, at: NOW - 5 * H },
		{ id: 'r7', thread: `${ADA.id}/t2`, parent: null, body: 'After', by: CY, at: NOW - 4 * H }
	);

	it('gathers the replies to my thread on one day, latest first, each person once', () => {
		const reply = notes(db).find((n) => n.kind === 'reply')!;
		expect(reply.who.map((w) => w.name)).toEqual(['Ada', 'Bo']);
		expect(reply.count).toBe(2);
		expect(reply.verb).toBe('replied to your thread');
		expect(reply.subject).toBe('My thread');
		expect(reply.quote).toBe('Again');
		expect(reply.at).toBe(NOW - H);
		// Straight to the latest of them.
		expect(reply.href).toBe(`/forum?thread=${encodeURIComponent(`${ME}/t1`)}#reply-r3`);
		expect(reply.personal).toBe(true);
	});

	it('tells me of replies after mine in someone else’s thread, and not before', () => {
		const also = notes(db).filter((n) => n.kind === 'also-reply');
		expect(also).toHaveLength(1);
		expect(also[0].who).toEqual([CY]);
		expect(also[0].subject).toBe('Ada’s thread');
	});

	it('lists threads others start as news from around the group, not mine', () => {
		const started = notes(db).filter((n) => n.kind === 'thread');
		expect(started.map((n) => n.subject)).toEqual(['Ada’s thread']);
		expect(started[0].personal).toBe(false);
	});

	it('keeps a reply on another day apart', () => {
		const later = empty();
		later.threads.push(db.threads[0]);
		later.replies.push(
			{ id: 'a', thread: `${ME}/t1`, parent: null, body: 'Yesterday', by: ADA, at: NOW - DAY },
			{ id: 'b', thread: `${ME}/t1`, parent: null, body: 'Today', by: BO, at: NOW - H }
		);
		expect(notes(later).map((n) => n.quote)).toEqual(['Today', 'Yesterday']);
	});
});

describe('polls', () => {
	it('gathers votes in my poll by day, with the voters’ names', () => {
		const db = empty();
		db.polls.push(
			poll({
				votes: [
					{ by: ADA.id, picks: [0], at: NOW - 3 * H },
					{ by: BO.id, picks: [1], at: NOW - 2 * H },
					{ by: ME, picks: [0], at: NOW - H },
					// A vote from before votes had dates is not told.
					{ by: CY.id, picks: [0] }
				]
			})
		);
		const votes = notes(db).filter((n) => n.kind === 'votes');
		expect(votes).toHaveLength(1);
		expect(votes[0].who.map((w) => w.name)).toEqual(['Bo', 'Ada']);
		expect(votes[0].verb).toBe('voted in your poll');
	});

	it('tells me of comments on my poll, and later ones on a poll I commented on', () => {
		const db = empty();
		db.polls.push(poll(), poll({ id: `${ADA.id}/p2`, question: 'Cats?', by: ADA }));
		db.comments.push(
			{ id: 'c1', poll: `${ME}/poll1`, body: 'Tea!', by: BO, at: NOW - 2 * H },
			{ id: 'c2', poll: `${ADA.id}/p2`, body: 'Early', by: BO, at: NOW - 5 * H },
			{ id: 'c3', poll: `${ADA.id}/p2`, body: 'Mine', by: YOU, at: NOW - 4 * H },
			{ id: 'c4', poll: `${ADA.id}/p2`, body: 'Late', by: CY, at: NOW - 3 * H }
		);
		const list = notes(db);
		expect(list.find((n) => n.kind === 'comment')?.quote).toBe('Tea!');
		expect(list.filter((n) => n.kind === 'also-comment').map((n) => n.quote)).toEqual(['Late']);
		// Ada's poll is news from around the group.
		expect(list.find((n) => n.kind === 'poll')?.subject).toBe('Cats?');
	});

	it('says when my poll, or one I voted in, has closed, and how it came out', () => {
		const db = empty();
		db.polls.push(
			poll({
				closes: NOW - H,
				votes: [
					{ by: ADA.id, picks: [1], at: NOW - 3 * H },
					{ by: BO.id, picks: [1], at: NOW - 3 * H },
					{ by: CY.id, picks: [0], at: NOW - 3 * H }
				]
			}),
			poll({
				id: `${ADA.id}/p2`,
				by: ADA,
				closes: NOW - 2 * H,
				votes: [
					{ by: ME, picks: [0], at: NOW - 4 * H },
					{ by: BO.id, picks: [1], at: NOW - 4 * H }
				]
			}),
			// Closes later: nothing to say yet.
			poll({ id: `${ADA.id}/p3`, by: ADA, closes: NOW + H, votes: [{ by: ME, picks: [0] }] }),
			// Closed, but I neither asked nor voted.
			poll({ id: `${ADA.id}/p4`, by: ADA, closes: NOW - H })
		);
		const closed = notes(db).filter((n) => n.kind === 'poll-closed');
		expect(closed.map((n) => [n.verb, n.quote])).toEqual([
			['Your poll has closed', 'Coffee won, with 67%. 3 votes.'],
			['A poll you voted in has closed', 'Tea and Coffee tied. 2 votes.']
		]);
		expect(closed[0].who).toEqual([]);
	});
});

describe('the icebreakers, arcade and chat', () => {
	it('tells me of answers to my question, and when it came up', () => {
		const db = empty();
		// Added two days ago: it comes up today at the latest.
		const question = { id: `${ME}/q1`, text: 'Best snack?', by: YOU, at: NOW - 2 * DAY };
		db.questions.push(question);
		db.answers.push(
			{ id: 'a1', prompt: question.id, text: 'Crisps', by: ADA, at: NOW - H },
			{ id: 'a2', prompt: question.id, text: 'Mine', by: YOU, at: NOW - H },
			{ id: 'a3', prompt: 'site-question', text: 'Other', by: BO, at: NOW - H }
		);
		const list = notes(db);
		expect(list.filter((n) => n.kind === 'answer').map((n) => n.quote)).toEqual(['Crisps']);
		const up = list.find((n) => n.kind === 'question-up');
		expect(up?.verb).toMatch(/^Your question (is today’s|was the day’s) icebreaker$/);
		expect(up?.at).toBeLessThanOrEqual(NOW);
	});

	describe('replies and reactions on answers', () => {
		const mine = {
			id: `${ME}/rabbit-hole`,
			prompt: 'rabbit-hole',
			text: 'Moss',
			by: YOU,
			at: NOW - 6 * H
		};
		const adas = {
			id: `${ADA.id}/rabbit-hole`,
			prompt: 'rabbit-hole',
			text: 'Ovens',
			by: ADA,
			at: NOW - 6 * H
		};
		const reply = (
			id: string,
			answer: string,
			body: string,
			by: typeof ADA,
			at: number,
			parent: string | null = null
		) => ({ id, answer, parent, body, by, at });
		const href = (answer: string) =>
			`/icebreakers?q=rabbit-hole#answer-${answer.replaceAll(':', '_').replaceAll('/', '~')}`;
		/** A reply under an answer opens at the reply, as a forum reply does. */
		const at = (reply: string) =>
			`/icebreakers?q=rabbit-hole#reply-${reply.replaceAll(':', '_').replaceAll('/', '~')}`;

		it('tells me of replies to my answer, and later ones under an answer I replied to', () => {
			const db = empty();
			db.answers.push(mine, adas);
			db.answerReplies.push(
				reply('r1', mine.id, 'Which moss?', BO, NOW - 2 * H),
				reply('r2', adas.id, 'Early', BO, NOW - 5 * H),
				reply('r3', adas.id, 'Mine', YOU, NOW - 4 * H),
				reply('r4', adas.id, 'Late', CY, NOW - 3 * H),
				reply('r5', adas.id, 'Pictures soon', ADA, NOW - H)
			);
			const list = notes(db);
			const toMine = list.find((n) => n.kind === 'answer-reply');
			expect(toMine).toMatchObject({
				verb: 'replied to your answer to',
				subject: 'What is the last rabbit hole you fell down?',
				quote: 'Which moss?',
				href: at('r1'),
				room: 'icebreakers',
				personal: true
			});
			// Cy's and Ada's came after mine, Bo's before; they are gathered as one, with the latest's words.
			const also = list.filter((n) => n.kind === 'also-answer-reply');
			expect(also).toHaveLength(1);
			expect(also[0]).toMatchObject({
				who: [ADA, CY],
				verb: 'also replied under their answer to',
				quote: 'Pictures soon',
				href: at('r5')
			});
		});

		it('tells me of a reply to my reply under an answer, above its being a later reply', () => {
			const db = empty();
			db.answers.push(mine, adas);
			db.answerReplies.push(
				reply(`${ME}/r1`, adas.id, 'Which ovens?', YOU, NOW - 3 * H),
				reply('r2', adas.id, 'The bread ones', BO, NOW - 2 * H, `${ME}/r1`),
				reply('r3', adas.id, 'Not to you', CY, NOW - H, 'r2'),
				reply('r4', mine.id, 'Under mine, to me', ADA, NOW - H / 2, `${ME}/r9`)
			);
			const list = notes(db);
			expect(list.find((n) => n.kind === 'reply-to-you')).toMatchObject({
				who: [BO],
				verb: 'replied to you under Ada’s answer to',
				quote: 'The bread ones',
				href: at('r2')
			});
			// Cy answered Bo, not me: a later reply under an answer I replied to.
			expect(list.find((n) => n.kind === 'also-answer-reply')?.who).toEqual([CY]);
			// A parent that is not here is not mine: under my answer, it is a reply to my answer.
			expect(list.find((n) => n.kind === 'answer-reply')?.quote).toBe('Under mine, to me');
		});

		it('tells me when a reply mentions me, above its being a reply to my answer', () => {
			const db = empty();
			db.answers.push(mine, adas);
			db.answerReplies.push(
				reply('r1', mine.id, 'Ask @me.example.com', BO, NOW - 2 * H),
				reply('r2', adas.id, 'Also @me.example.com', BO, NOW - H)
			);
			const list = notes(db, 'me.example.com');
			expect(kinds(list)).toEqual(['mention', 'mention']);
			expect(list.map((n) => n.verb)).toEqual([
				'mentioned you in a reply under Ada’s answer to',
				'mentioned you in a reply under your answer to'
			]);
		});

		it('says nothing of replies to answers that are gone, or of my own', () => {
			const db = empty();
			db.answers.push(mine);
			db.answerReplies.push(
				reply('r1', `${ADA.id}/gone`, 'Hm', BO, NOW - H),
				reply('r2', mine.id, 'Talking to myself', YOU, NOW - H)
			);
			expect(notes(db)).toEqual([]);
		});

		it('gathers reactions to my answer and to my replies under answers', () => {
			const db = empty();
			db.answers.push(mine, adas);
			db.answerReplies.push(reply(`${ME}/r1`, adas.id, 'Which ovens?', YOU, NOW - 3 * H));
			db.reactions.push(
				{ id: 'x1', on: 'answer', subject: mine.id, emoji: '🌱', by: ADA.id, at: NOW - 2 * H },
				{ id: 'x2', on: 'answer', subject: mine.id, emoji: '🌱', by: BO.id, at: NOW - H },
				{ id: 'x3', on: 'answer', subject: adas.id, emoji: '🍞', by: BO.id, at: NOW - H },
				{ id: 'x4', on: 'reply', subject: `${ME}/r1`, emoji: '👍', by: ADA.id, at: NOW - H }
			);
			const got = notes(db).map((n) => [n.who.map((w) => w.name).join(' '), n.verb, n.href]);
			expect(got).toEqual(
				expect.arrayContaining([
					['Bo Ada', 'reacted 🌱 to your answer to', href(mine.id)],
					['Ada', 'reacted 👍 to your reply under their answer to', at(`${ME}/r1`)]
				])
			);
			expect(got).toHaveLength(2);
		});
	});

	it('tells me when someone beats my best, whichever way better goes', () => {
		const db = empty();
		db.scores.push(
			{ id: 's1', game: 'circle', value: 90, by: YOU, at: NOW - 5 * H },
			{ id: 's2', game: 'circle', value: 95, by: ADA, at: NOW - 2 * H },
			{ id: 's3', game: 'circle', value: 85, by: BO, at: NOW - 2 * H },
			// Better, but before I set mine.
			{ id: 's4', game: 'circle', value: 99, by: CY, at: NOW - 6 * H },
			{ id: 's5', game: 'reaction', value: 250, by: YOU, at: NOW - 5 * H },
			{ id: 's6', game: 'reaction', value: 200, by: BO, at: NOW - H },
			{ id: 's7', game: 'reaction', value: 300, by: ADA, at: NOW - H }
		);
		const beaten = notes(db).filter((n) => n.kind === 'beat');
		expect(beaten.map((n) => [n.who.map((w) => w.name), n.verb])).toEqual([
			[['Bo'], 'beat your best at Reaction time'],
			[['Ada'], 'beat your best at Perfect circle']
		]);
		expect(beaten[1].subject).toBe('95.0%, against your 90.0%');
	});

	it('holds a Typing speed score against my best at the same way of playing', () => {
		const db = empty();
		db.scores.push(
			{ id: 's1', game: 'typing', mode: 'words', value: 70, by: YOU, at: NOW - 5 * H },
			{ id: 's2', game: 'typing', mode: 'sentences', value: 60, by: YOU, at: NOW - 5 * H },
			{ id: 's3', game: 'typing', mode: 'flawless', value: 20, by: YOU, at: NOW - 5 * H },
			// Slower than my Words, but quicker than my Sentences.
			{ id: 's4', game: 'typing', mode: 'sentences', value: 65, by: ADA, at: NOW - 2 * H },
			{ id: 's5', game: 'typing', mode: 'flawless', value: 31, by: BO, at: NOW - H },
			// Quicker than all of mine, at one I have not played.
			{ id: 's6', game: 'typing', mode: 'passage', value: 120, by: BO, at: NOW - H }
		);
		const beaten = notes(db).filter((n) => n.kind === 'beat');
		expect(beaten.map((n) => [n.verb, n.subject])).toEqual([
			['beat your best at Typing speed', '31 words in No mistakes, against your 20 words'],
			['beat your best at Typing speed', '65 wpm in Sentences, against your 60 wpm']
		]);
	});

	describe('nested replies and mentions', () => {
		const forum = () => {
			const db = empty();
			db.threads.push(
				{ id: `${ADA.id}/t1`, title: 'Ada’s thread', body: 'Hers', by: ADA, at: NOW - 30 * H },
				{ id: `${ME}/t2`, title: 'My thread', body: 'Mine', by: YOU, at: NOW - 30 * H }
			);
			db.replies.push(
				{ id: 'mine', thread: `${ADA.id}/t1`, parent: null, body: 'Me', by: YOU, at: NOW - 9 * H },
				{ id: 'bo1', thread: `${ADA.id}/t1`, parent: null, body: 'Bo', by: BO, at: NOW - 8 * H }
			);
			return db;
		};

		it('tells me when someone answers my reply, not only my thread', () => {
			const db = forum();
			db.replies.push({
				id: 'cy1',
				thread: `${ADA.id}/t1`,
				parent: 'mine',
				body: 'To you',
				by: CY,
				at: NOW - 2 * H
			});
			const note = notes(db).find((n) => n.kind === 'reply-to-you')!;
			expect(note.who.map((w) => w.name)).toEqual(['Cy']);
			expect(note.verb).toBe('replied to you in');
			expect(note.subject).toBe('Ada’s thread');
			expect(note.personal).toBe(true);
			expect(note.href).toBe(`/forum?thread=${encodeURIComponent(`${ADA.id}/t1`)}#reply-cy1`);
			// Said once, not again as "also replied".
			expect(notes(db).filter((n) => n.quote === 'To you')).toHaveLength(1);
		});

		it('does not count a reply to someone else’s reply as one to me', () => {
			const db = forum();
			db.replies.push({
				id: 'cy1',
				thread: `${ADA.id}/t1`,
				parent: 'bo1',
				body: 'To Bo',
				by: CY,
				at: NOW - 2 * H
			});
			expect(kinds(notes(db)).filter((k) => k.includes('reply'))).toEqual(['also-reply']);
		});

		it('tells me when a reply mentions me, above its being a reply to me or my thread', () => {
			const db = forum();
			db.replies.push(
				{
					id: 'cy1',
					thread: `${ADA.id}/t1`,
					parent: 'mine',
					body: 'Right, @me.test?',
					by: CY,
					at: NOW - 2 * H
				},
				{ id: 'bo2', thread: `${ME}/t2`, parent: null, body: 'cc @me.test', by: BO, at: NOW - H }
			);
			const got = notes(db, 'me.test');
			expect(
				got.filter((n) => n.kind === 'mention').map((n) => [n.who[0].name, n.verb, n.subject])
			).toEqual([
				['Bo', 'mentioned you in', 'My thread'],
				['Cy', 'mentioned you in', 'Ada’s thread']
			]);
			// Neither is said again as a reply to me or to my thread.
			expect(kinds(got)).not.toContain('reply-to-you');
			expect(kinds(got)).not.toContain('reply');
		});

		it('makes a new thread that mentions me about me, and one that does not news', () => {
			const db = forum();
			db.threads.push(
				{ id: `${BO.id}/t3`, title: 'For @me.test', body: 'Hi', by: BO, at: NOW - H },
				{
					id: `${CY.id}/t4`,
					title: 'Plans',
					body: 'What do you think, @me.test?',
					by: CY,
					at: NOW - H
				}
			);
			const got = notes(db, 'me.test').filter((n) => n.at === NOW - H);
			expect(got.map((n) => [n.kind, n.verb, n.subject, n.personal]).sort()).toEqual([
				['mention', 'mentioned you in a new thread', 'For @me.test', true],
				['mention', 'mentioned you in a new thread', 'Plans', true]
			]);
			// Without my handle known, they are news like any other thread.
			expect(kinds(notes(db).filter((n) => n.at === NOW - H))).toEqual(['thread', 'thread']);
		});

		it('does not tell me about my own mention of myself', () => {
			const db = forum();
			db.replies.push({
				id: 'me2',
				thread: `${ADA.id}/t1`,
				parent: null,
				body: 'I am @me.test',
				by: YOU,
				at: NOW - H
			});
			expect(kinds(notes(db, 'me.test'))).not.toContain('mention');
		});
	});

	it('finds my handle in the chat, as a word of its own', () => {
		expect(mentions('hi @me.test!', 'me.test')).toBe(true);
		expect(mentions('@ME.test what do you think', 'me.test')).toBe(true);
		expect(mentions('(@me.test)', 'me.test')).toBe(true);
		expect(mentions('see @me.test.', 'me.test')).toBe(true);
		expect(mentions('@me.testing', 'me.test')).toBe(false);
		expect(mentions('@me.test.example', 'me.test')).toBe(false);
		expect(mentions('mail me@me.test', 'me.test')).toBe(false);
		expect(mentions('@me.test', null)).toBe(false);

		const db = empty();
		db.messages.push(
			{ id: 'm1', by: ADA, text: 'ask @me.test', at: NOW - H, channel: 'chat' },
			{ id: 'm2', by: BO, text: 'or @me.test', at: NOW - H, channel: 'chat' },
			{ id: 'm3', by: YOU, text: 'I am @me.test', at: NOW - H, channel: 'chat' }
		);
		// Each mention stands alone.
		expect(kinds(notes(db, 'me.test'))).toEqual(['mention', 'mention']);
		expect(notes(db)).toEqual([]);
	});

	it('says when someone called me to the chat', () => {
		expect(mentions('come @@me.test', 'me.test')).toBe(true);
		expect(mentions('x@@me.test', 'me.test')).toBe(false);
		const db = empty();
		db.messages.push({
			id: 'm1',
			by: ADA,
			text: 'come here @@me.test',
			at: NOW - H,
			channel: 'chat'
		});
		const [note] = notes(db, 'me.test');
		expect(note.kind).toBe('summon');
		expect(note.verb).toBe('called you to the chat');
		// It goes to the line itself, which the chat brings into view.
		expect(note.href).toBe('/chat#line-m1');
	});

	it('names the room’s channel a mention or a call was in, and links to it', () => {
		const db = empty();
		db.messages.push(
			{ id: 'm1', by: ADA, text: 'see @me.test', at: NOW - 2 * H, channel: 'polls' },
			{ id: 'm2', by: BO, text: 'come @@me.test', at: NOW - H, channel: 'arcade' }
		);
		const found = notes(db, 'me.test').map((n) => [n.verb, n.href, n.room]);
		expect(found).toEqual([
			['called you to the Arcade chat', '/chat?channel=arcade#line-m2', 'arcade'],
			['mentioned you in the Polls chat', '/chat?channel=polls#line-m1', 'polls']
		]);
	});

	it('says when someone replied to a line of mine, even one older than the chat keeps', () => {
		const db = empty();
		db.messages.push(
			{ id: `${ME}/m1`, by: YOU, text: 'Tea or coffee?', at: NOW - 3 * H, channel: 'polls' },
			{
				id: `${ADA.id}/m2`,
				by: ADA,
				text: 'Tea',
				at: NOW - 2 * H,
				channel: 'polls',
				parent: `${ME}/m1`
			},
			{
				id: `${BO.id}/m3`,
				by: BO,
				text: 'Coffee',
				at: NOW - H,
				channel: 'polls',
				parent: `${ME}/m1`
			},
			{
				id: `${CY.id}/m4`,
				by: CY,
				text: 'what did I say?',
				at: NOW - H,
				channel: 'chat',
				parent: `${ME}/long-gone`
			},
			// A reply to someone else's line, or my own reply to myself, is nothing to hear about.
			{
				id: `${CY.id}/m5`,
				by: CY,
				text: 'agreed',
				at: NOW - H,
				channel: 'polls',
				parent: `${ADA.id}/m2`
			},
			{ id: `${ME}/m6`, by: YOU, text: 'ok', at: NOW - H, channel: 'polls', parent: `${ME}/m1` }
		);
		const found = notes(db, 'me.test').map((n) => [
			n.kind,
			whoLine(n.who.map((w) => w.name)),
			n.verb,
			n.href
		]);
		expect(found).toEqual([
			[
				'reply-to-you',
				'Cy',
				'replied to you in the chat',
				`/chat#line-${CY.id.replaceAll(':', '_')}~m4`
			],
			[
				'reply-to-you',
				'Bo and Ada',
				'replied to you in the Polls chat',
				`/chat?channel=polls#line-${BO.id.replaceAll(':', '_')}~m3`
			]
		]);
	});

	it('takes a reply that mentions me as a mention', () => {
		const db = empty();
		db.messages.push({
			id: `${ADA.id}/m2`,
			by: ADA,
			text: 'yes @me.test',
			at: NOW - H,
			channel: 'chat',
			parent: `${ME}/m1`
		});
		expect(kinds(notes(db, 'me.test'))).toEqual(['mention']);
	});

	it('gathers reactions to what I wrote, one notification an emoji', () => {
		const db = empty();
		db.messages.push(
			{ id: `${ME}/m1`, by: YOU, text: 'Morning all', at: NOW - 3 * H, channel: 'chat' },
			{ id: `${ADA.id}/m2`, by: ADA, text: 'Morning', at: NOW - 3 * H, channel: 'chat' }
		);
		db.threads.push({ id: `${ME}/t1`, title: 'Tea', body: 'Which?', by: YOU, at: NOW - 3 * H });
		db.replies.push({
			id: `${ME}/r1`,
			thread: `${ME}/t1`,
			parent: null,
			body: 'Green',
			by: YOU,
			at: NOW - 3 * H
		});
		const react = (
			by: string,
			on: 'message' | 'thread' | 'reply',
			subject: string,
			emoji: string,
			at: number
		) => ({
			id: `${by}/${at}`,
			on,
			subject,
			emoji,
			by,
			at
		});
		db.reactions.push(
			react(ADA.id, 'message', `${ME}/m1`, '👍', NOW - 2 * H),
			react(BO.id, 'message', `${ME}/m1`, '👍', NOW - H),
			react(CY.id, 'message', `${ME}/m1`, '🎉', NOW - H),
			react(ADA.id, 'thread', `${ME}/t1`, '❤️', NOW - H),
			react(ADA.id, 'reply', `${ME}/r1`, '😂', NOW - H),
			react(ME, 'message', `${ME}/m1`, '👍', NOW - H),
			react(BO.id, 'message', `${ADA.id}/m2`, '👍', NOW - H)
		);
		const got = notes(db).map((n) => [n.who.map((w) => w.name).join(' '), n.verb, n.href]);
		expect(got).toEqual(
			expect.arrayContaining([
				[
					'Bo Ada',
					'reacted 👍 to your line in the chat',
					`/chat#line-${ME.replaceAll(':', '_')}~m1`
				],
				['Cy', 'reacted 🎉 to your line in the chat', `/chat#line-${ME.replaceAll(':', '_')}~m1`],
				['Ada', 'reacted ❤️ to your thread', `/forum?thread=${encodeURIComponent(`${ME}/t1`)}`],
				['Ada', 'reacted 😂 to your reply in', expect.stringContaining('#reply-')]
			])
		);
		expect(got).toHaveLength(4);
		expect(notes(db).every((n) => n.personal && n.kind === 'reaction')).toBe(true);
	});

	it('names no title in a reaction to my reply in a thread that is hidden from me', () => {
		const db = empty();
		db.threads.push({
			id: `${BO.id}/t1`,
			title: 'Bo’s thread',
			body: '',
			by: BO,
			at: NOW - 3 * H,
			veil: 'mute'
		});
		db.replies.push({
			id: `${ME}/r1`,
			thread: `${BO.id}/t1`,
			parent: null,
			body: 'Green',
			by: YOU,
			at: NOW - 2 * H
		});
		db.reactions.push({
			id: `${ADA.id}/x1`,
			on: 'reply',
			subject: `${ME}/r1`,
			emoji: '👍',
			by: ADA.id,
			at: NOW - H
		});
		expect(notes(db).map((n) => [n.verb, n.subject])).toEqual([
			['reacted 👍 to your reply in a hidden thread', '']
		]);
	});
});

describe('pokes', () => {
	const db = empty();
	db.pokes.push(
		{ id: `${ADA.id}/k1`, by: ADA.id, to: ME, at: NOW - 3 * H },
		{ id: `${BO.id}/k2`, by: BO.id, to: ME, at: NOW - 2 * H },
		{ id: `${ADA.id}/k3`, by: ADA.id, to: ME, at: NOW - H },
		// Not of me, and my own of someone else.
		{ id: `${ADA.id}/k4`, by: ADA.id, to: BO.id, at: NOW - H },
		{ id: `${ME}/k5`, by: ME, to: ADA.id, at: NOW - H },
		// The day before: a notification of its own.
		{ id: `${CY.id}/k6`, by: CY.id, to: ME, at: NOW - 20 * H }
	);

	it('says who poked me, one notification a day, about me', () => {
		expect(notes(db)).toMatchObject([
			{
				kind: 'poke',
				at: NOW - H,
				who: [
					{ id: ADA.id, name: 'Ada' },
					{ id: BO.id, name: 'Bo' }
				],
				count: 2,
				verb: 'poked you',
				href: '/',
				personal: true
			},
			{ kind: 'poke', at: NOW - 20 * H, who: [{ id: CY.id, name: 'Cy' }], count: 1 }
		]);
	});

	it('says nothing of them to someone who takes none', () => {
		expect(groupNotes(db, ME, { now: NOW, offset: 0, pokes: false })).toEqual([]);
		expect(kinds(groupNotes(db, ME, { now: NOW, offset: 0, pokes: true }))).toEqual([
			'poke',
			'poke'
		]);
	});
});

describe('what is looked at', () => {
	it('is the last 30 days, and nothing dated later than now', () => {
		const db = empty();
		db.threads.push(
			{ id: 'old', title: 'Old', body: '', by: ADA, at: NOW - WINDOW_MS - 1 },
			{ id: 'new', title: 'New', body: '', by: ADA, at: NOW - WINDOW_MS + H },
			{ id: 'ahead', title: 'Ahead', body: '', by: ADA, at: NOW + H }
		);
		expect(notes(db).map((n) => n.subject)).toEqual(['New']);
	});

	it('remembers from before then where I have replied', () => {
		const db = empty();
		const old = NOW - WINDOW_MS - DAY;
		db.threads.push({ id: 't', title: 'Tea', body: '', by: ADA, at: old });
		db.replies.push(
			{ id: 'mine', thread: 't', parent: null, body: 'Green', by: YOU, at: old },
			{ id: 'later', thread: 't', parent: null, body: 'Black', by: BO, at: NOW - H }
		);
		expect(kinds(notes(db))).toEqual(['also-reply']);
	});
});

describe('the helpers', () => {
	it('names who did it', () => {
		expect(whoLine([])).toBe('');
		expect(whoLine(['Ada'])).toBe('Ada');
		expect(whoLine(['Ada', 'Bo'])).toBe('Ada and Bo');
		expect(whoLine(['Ada', 'Bo', 'Cy'])).toBe('Ada, Bo and one other');
		expect(whoLine(['Ada', 'Bo'], 5)).toBe('Ada, Bo and 3 others');
	});

	it('cuts text at a word', () => {
		expect(snippet('short')).toBe('short');
		expect(snippet('one  two\nthree')).toBe('one two three');
		expect(snippet('a quick brown fox jumps over', 20)).toBe('a quick brown fox…');
	});

	const note = (over: Partial<Note>): Note => ({
		id: Math.random().toString(),
		source: 'group',
		kind: 'x',
		at: NOW,
		who: [],
		count: 0,
		verb: '',
		personal: false,
		...over
	});

	it('counts on the bell what is about you, announcements, and Bluesky from the cluster', () => {
		const list = [
			note({ personal: true }),
			note({ personal: false }),
			note({ source: 'announcement' }),
			note({ source: 'bluesky', personal: true, cluster: true }),
			note({ source: 'bluesky', personal: true, cluster: false }),
			note({ personal: true, at: NOW - DAY })
		];
		expect(unread(list, NOW - H)).toBe(3);
	});

	it('leaves out of the count what was already read in the Bluesky app, and only that', () => {
		const list = [
			note({ source: 'bluesky', personal: true, cluster: true, at: NOW - 30 * 60_000 }),
			note({ source: 'bluesky', personal: true, cluster: true, at: NOW }),
			note({ personal: true, at: NOW - 30 * 60_000 })
		];
		// Read in Bluesky up to ten minutes ago; read here up to an hour ago.
		expect(unread(list, NOW - H, NOW - 10 * 60_000)).toBe(2);
		expect(isNewSince(list[0], NOW - H, NOW - 10 * 60_000)).toBe(false);
		expect(isNewSince(list[2], NOW - H, NOW - 10 * 60_000)).toBe(true);
		expect(isNewSince(list[1], NOW, 0)).toBe(false);
	});

	it('narrows the list to the simcluster, Bluesky or announcements', () => {
		const room = note({ personal: true });
		const news = note({ personal: false });
		const told = note({ source: 'announcement' });
		const ours = note({ source: 'bluesky', cluster: true });
		const theirs = note({ source: 'bluesky', cluster: false });
		const all = [room, news, told, ours, theirs];
		expect(all.filter((n) => shows('all', n))).toEqual(all);
		expect(all.filter((n) => shows('simcluster', n))).toEqual([room, news, told, ours]);
		expect(all.filter((n) => shows('bluesky', n))).toEqual([ours, theirs]);
		expect(all.filter((n) => shows('announcements', n))).toEqual([told]);
		expect(fromCluster(theirs)).toBe(false);
	});

	it('puts every source together, newest first, each once', () => {
		const a = { id: 'a', at: 1 } as Note;
		const b = { id: 'b', at: 3 } as Note;
		const c = { id: 'c', at: 2 } as Note;
		expect(together([a, b], [c, a]).map((n) => n.id)).toEqual(['b', 'c', 'a']);
	});

	it('gathers by the local day', () => {
		const late = Date.parse('2026-12-20T23:30:00Z');
		expect(dayKey(late, 0)).toBe(dayKey(NOW, 0));
		// An hour behind UTC (offset 60), it is still the 20th; an hour ahead (-60), the 21st.
		expect(dayKey(late, 60)).toBe(dayKey(NOW, 0));
		expect(dayKey(late, -60)).toBe(dayKey(NOW, 0) + 1);
	});
});
