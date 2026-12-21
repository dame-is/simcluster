import { describe, expect, it } from 'vitest';
import { dayOf, promptOfDay } from '#lib/data/prompts.ts';
import { CHAT_LINES, type Db, type Poll } from '#lib/data/types.ts';
import type { Note } from '#lib/notifications/notes.ts';
import {
	awayFor,
	cameBack,
	current,
	headline,
	heard,
	KEEP_MS,
	lastLookIn,
	LEAST_AWAY,
	OFFER_MS,
	offers,
	readReturn,
	summaryOf,
	whenWas,
	worthTelling,
	type Return
} from './away.ts';

const ME = 'did:plc:me';
const YOU = { id: ME, name: 'You' };
const ADA = { id: 'did:plc:ada', name: 'Ada' };
const BO = { id: 'did:plc:bo', name: 'Bo' };
const CY = { id: 'did:plc:cy', name: 'Cy' };

/** Noon UTC on 22 December 2026. */
const NOW = Date.parse('2026-12-22T12:00:00Z');
const H = 3_600_000;
/** Away for two days. */
const SINCE = NOW - 48 * H;

const empty = (): Db => ({
	v: 1,
	messages: [],
	threads: [],
	replies: [],
	experiments: [],
	scores: [],
	answers: [],
	questions: [],
	polls: [],
	comments: [],
	answerReplies: [],
	drawings: [],
	notes: [],
	reactions: []
});

const poll = (over: Partial<Poll>): Poll => ({
	id: 'ada/p',
	question: 'Tea or coffee?',
	options: ['Tea', 'Coffee'],
	method: 'single',
	results: 'voters',
	closes: null,
	by: ADA,
	at: NOW - 100 * H,
	votes: [],
	...over
});

const note = (over: Partial<Note>): Note => ({
	id: 'n',
	source: 'group',
	kind: 'reply',
	at: NOW - H,
	who: [ADA],
	count: 1,
	verb: 'replied to your thread',
	personal: true,
	...over
});

const summary = (db: Db, notes: Note[] = []) => summaryOf(db, ME, SINCE, NOW, notes);
const part = (db: Db, room: string) => summary(db).rooms.find((p) => p.room === room);

describe('coming back', () => {
	it('is coming back only after long enough away, and never for someone not seen before', () => {
		expect(cameBack(0, NOW)).toBeNull();
		expect(cameBack(NOW - LEAST_AWAY + 1, NOW)).toBeNull();
		expect(cameBack(NOW - LEAST_AWAY, NOW)).toEqual({
			since: NOW - LEAST_AWAY,
			at: NOW,
			answered: false
		});
	});

	it('takes in being on the site on another device while away', () => {
		const ret: Return = { since: SINCE, at: NOW, answered: false };
		// On the phone a day ago: away for a day, not two.
		expect(heard(ret, NOW - 24 * H)).toEqual({ ...ret, since: NOW - 24 * H });
		// On the phone an hour ago: not away at all.
		expect(heard(ret, NOW - H)).toBeNull();
		// From before they left, or from this visit: nothing new.
		expect(heard(ret, SINCE - H)).toBe(ret);
		expect(heard(ret, NOW + 1000)).toBe(ret);
	});

	it('reads when the account last saw the person from their latest look in a room', () => {
		expect(lastLookIn(undefined)).toBe(0);
		expect(lastLookIn({ since: '2026-12-21T11:00:00.000Z', rooms: [] })).toBe(0);
		expect(
			lastLookIn({
				rooms: [
					{ room: 'chat', at: '2026-12-21T10:00:00.000Z' },
					{ room: 'forum', at: '2026-12-20T10:00:00.000Z' }
				]
			})
		).toBe(Date.parse('2026-12-21T10:00:00.000Z'));
	});

	it('comes up by itself as chosen, until answered, or the summary is gone from the overview', () => {
		const ret: Return = { since: NOW - 10 * H, at: NOW, answered: false };
		expect(offers('8h', ret, NOW)).toBe(true);
		expect(offers('24h', ret, NOW)).toBe(false);
		expect(offers('off', ret, NOW)).toBe(false);
		expect(offers('8h', { ...ret, answered: true }, NOW)).toBe(false);
		// Held back a while (behind the welcome, say), it still comes up.
		expect(offers('8h', ret, NOW + OFFER_MS)).toBe(true);
		expect(offers('8h', ret, NOW + KEEP_MS)).toBe(false);
		expect(offers('8h', null, NOW)).toBe(false);
	});

	it('keeps the summary to hand for a while after coming back, answered or not', () => {
		const ret: Return = { since: SINCE, at: NOW, answered: true };
		expect(current(ret, NOW + KEEP_MS - 1)).toBe(ret);
		expect(current(ret, NOW + KEEP_MS)).toBeNull();
	});

	it('reads back only what is a return', () => {
		expect(readReturn(JSON.stringify({ since: SINCE, at: NOW, answered: true }))).toEqual({
			since: SINCE,
			at: NOW,
			answered: true
		});
		expect(readReturn(JSON.stringify({ since: SINCE, at: NOW }))?.answered).toBe(false);
		expect(readReturn(null)).toBeNull();
		expect(readReturn('nope')).toBeNull();
		expect(readReturn(JSON.stringify({ since: NOW, at: SINCE }))).toBeNull();
		expect(readReturn(JSON.stringify({ since: 'x', at: NOW }))).toBeNull();
	});
});

describe('summaryOf', () => {
	it('counts what others said in the chat while you were away, and nothing of yours', () => {
		const db = empty();
		db.messages = [
			{ id: 'a/0', by: ADA, text: 'before', at: SINCE - H },
			{ id: 'a/1', by: ADA, text: 'hi', at: SINCE + H },
			{ id: 'b/1', by: BO, text: 'hey', at: SINCE + 2 * H },
			{ id: 'a/2', by: ADA, text: 'again', at: NOW - H },
			{ id: 'me/1', by: YOU, text: 'mine', at: NOW - H }
		];
		expect(part(db, 'chat')).toEqual({
			room: 'chat',
			count: 3,
			line: '3 lines from 2 people.',
			picks: []
		});
	});

	it('says "at least" when the chat has let go of lines from while you were away', () => {
		const db = empty();
		db.messages = Array.from({ length: CHAT_LINES }, (_, i) => ({
			id: `a/${i}`,
			by: ADA,
			text: 'busy',
			at: SINCE + H + i
		}));
		expect(part(db, 'chat')?.line).toBe(
			`At least ${CHAT_LINES} lines from 1 person (the chat keeps its last ${CHAT_LINES}).`
		);
	});

	it('picks out the threads with the most going on in the forum', () => {
		const db = empty();
		db.threads = [
			{ id: 'me/t', title: 'Mine', body: '', by: YOU, at: SINCE - 10 * H },
			{ id: 'a/t', title: 'Fresh', body: '', by: ADA, at: NOW - 2 * H },
			{ id: 'b/t', title: 'Quiet', body: '', by: BO, at: SINCE - 5 * H }
		];
		db.replies = [
			{ id: 'a/1', thread: 'me/t', parent: null, body: 'x', by: ADA, at: SINCE + H },
			{ id: 'b/1', thread: 'me/t', parent: null, body: 'y', by: BO, at: SINCE + 2 * H },
			{ id: 'me/1', thread: 'me/t', parent: null, body: 'z', by: YOU, at: SINCE + 3 * H },
			{ id: 'c/1', thread: 'b/t', parent: null, body: 'w', by: CY, at: SINCE - H }
		];
		const forum = part(db, 'forum')!;
		expect(forum.count).toBe(3);
		expect(forum.line).toBe('1 new thread and 2 replies from 2 people.');
		expect(forum.picks).toEqual([
			{ text: 'Mine', href: '/forum?thread=me%2Ft', note: '2 new replies' },
			{ text: 'Fresh', href: '/forum?thread=a%2Ft', note: 'New, from Ada' }
		]);
	});

	it('says how a poll that closed came out, and never how an open one stands', () => {
		const db = empty();
		db.polls = [
			poll({
				id: 'ada/closed',
				question: 'Closed?',
				closes: NOW - 5 * H,
				votes: [
					{ by: BO.id, picks: [1] },
					{ by: CY.id, picks: [1] }
				]
			}),
			poll({
				id: 'bo/open',
				question: 'Open?',
				by: BO,
				at: NOW - 3 * H,
				votes: [{ by: ADA.id, picks: [0] }]
			})
		];
		const polls = part(db, 'polls')!;
		expect(polls.count).toBe(1);
		expect(polls.line).toBe('1 new poll from 1 person. 1 poll closed.');
		expect(polls.picks[0]).toEqual({
			text: 'Closed?',
			href: '/polls?poll=ada%2Fclosed',
			note: 'Closed. Coffee won, with 100%. 2 votes.'
		});
		expect(polls.picks[1]).toEqual({
			text: 'Open?',
			href: '/polls?poll=bo%2Fopen',
			note: 'New, from Bo'
		});
	});

	it('leaves out a poll that closed before you left', () => {
		const db = empty();
		db.polls = [poll({ closes: SINCE - H })];
		expect(part(db, 'polls')).toBeUndefined();
	});

	it('picks out a new top score in the arcade, but not one that is yours', () => {
		const db = empty();
		db.scores = [
			{ id: 'b/1', game: 'reaction', value: 250, by: BO, at: SINCE - H },
			{ id: 'a/1', game: 'reaction', value: 190, by: ADA, at: NOW - H },
			{ id: 'me/1', game: 'circle', value: 99, by: YOU, at: NOW - H },
			{ id: 'c/1', game: 'circle', value: 80, by: CY, at: NOW - 2 * H }
		];
		const arcade = part(db, 'arcade')!;
		expect(arcade.count).toBe(2);
		expect(arcade.line).toBe('2 games played by 2 people.');
		expect(arcade.picks).toEqual([
			{
				text: 'A new top score in Reaction time',
				href: '/arcade/reaction',
				note: 'Ada, 190 ms'
			}
		]);
	});

	it('brings up the day’s question once a new day has begun, with nothing else new', () => {
		const db = empty();
		const icebreakers = part(db, 'icebreakers')!;
		const days = dayOf(NOW) - dayOf(SINCE);
		expect(icebreakers.count).toBe(0);
		expect(icebreakers.line).toBe(`${days} new questions came up.`);
		expect(icebreakers.picks).toEqual([
			{
				text: promptOfDay(NOW).text,
				href: '/icebreakers',
				note: 'Today’s question, 0 answers so far'
			}
		]);
	});

	it('counts notes moved on the whiteboard apart from notes put up', () => {
		const db = empty();
		db.drawings = [{ id: 'a/d', by: ADA, at: NOW - H, strokes: [] }];
		db.notes = [
			{ id: 'b/n', by: BO, text: 'new', x: 0, y: 0, color: 'data-1', at: NOW - H, moved: NOW - H },
			{
				id: 'c/n',
				by: CY,
				text: 'old',
				x: 0,
				y: 0,
				color: 'data-2',
				at: SINCE - H,
				moved: NOW - H
			}
		];
		expect(part(db, 'whiteboard')?.line).toBe(
			'1 drawing, 1 new note and 1 note moved or changed from 3 people.'
		);
	});

	it('keeps the rooms in the site’s order, counts everything, and lists who took part, busiest first', () => {
		const db = empty();
		db.messages = [
			{ id: 'b/1', by: BO, text: '1', at: NOW - H },
			{ id: 'b/2', by: BO, text: '2', at: NOW - H },
			{ id: 'a/1', by: ADA, text: '3', at: NOW - H }
		];
		db.experiments = [
			{ id: 'c/e', title: 'Thing', about: '', url: '/', by: CY, at: NOW - H, votes: [] }
		];
		db.threads = [{ id: 'c/t', title: 'T', body: '', by: CY, at: NOW - H }];
		const all = summaryOf(db, ME, NOW - 2 * H, NOW);
		// The forum comes before the Lab on Home, though the chat had more.
		expect(all.rooms.filter((p) => p.count > 0).map((p) => p.room)).toEqual([
			'chat',
			'forum',
			'lab'
		]);
		expect(all.total).toBe(5);
		expect(all.people.map((p) => p.name)).toEqual(['Bo', 'Cy', 'Ada']);
		expect(headline(all)).toBe('5 new things in 3 rooms, from 3 people.');
	});

	it('has for you what the notifications say about you, and announcements, from while you were away', () => {
		const notes = [
			note({ id: 'mine', at: NOW - H }),
			note({ id: 'news', personal: false, verb: 'started a thread' }),
			note({ id: 'said', source: 'announcement', personal: false }),
			note({ id: 'bsky', source: 'bluesky', personal: true, cluster: true }),
			note({ id: 'old', at: SINCE - H })
		];
		const all = summary(empty(), notes);
		expect(all.forYou.map((n) => n.id)).toEqual(['mine', 'said']);
		expect(worthTelling(all)).toBe(true);
	});

	it('is not worth telling about when nobody added anything and nothing is for you', () => {
		const all = summaryOf(empty(), ME, NOW - 10 * H, NOW);
		expect(worthTelling(all)).toBe(false);
		expect(headline(all)).toBe('Nobody added anything to the rooms.');
	});
});

describe('in words', () => {
	it('says how long someone was away', () => {
		expect(awayFor(NOW - 20 * 60_000, NOW)).toBe('an hour');
		expect(awayFor(NOW - 9 * H, NOW)).toBe('9 hours');
		expect(awayFor(NOW - 35 * H, NOW)).toBe('35 hours');
		expect(awayFor(NOW - 48 * H, NOW)).toBe('2 days');
		expect(awayFor(NOW - 20 * 24 * H, NOW)).toBe('3 weeks');
		expect(awayFor(NOW - 90 * 24 * H, NOW)).toBe('3 months');
	});

	it('says when someone was last here', () => {
		expect(whenWas(NOW - 60_000, NOW)).toMatch(/^earlier today at /);
		expect(whenWas(NOW - 24 * H, NOW)).toMatch(/^yesterday at /);
		expect(whenWas(NOW - 3 * 24 * H, NOW)).toMatch(/^on \S+ at /);
		expect(whenWas(NOW - 30 * 24 * H, NOW)).toMatch(/^on .+ at /);
	});
});
