import { describe, expect, it } from 'vitest';
import type { Db } from '#lib/data/types.ts';
import type { RoomId } from '#lib/rooms.ts';
import {
	ahead,
	AHEAD,
	keptOf,
	laterLooks,
	lookedUpTo,
	looksFrom,
	looksOf,
	newsOf,
	newWords,
	readKept,
	shownCount,
	together
} from './news.ts';

const ME = 'did:plc:me';
const ADA = { id: 'did:plc:ada', name: 'Ada' };
const BO = { id: 'did:plc:bo', name: 'Bo' };
const CY = { id: 'did:plc:cy', name: 'Cy' };
const YOU = { id: ME, name: 'You' };

/** Noon UTC on 20 December 2026. */
const NOW = Date.parse('2026-12-20T12:00:00Z');
const H = 3_600_000;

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
	tapes: [],
	reactions: []
});

/** Every room last looked at an hour ago. */
const anHourAgo = () => NOW - H;
const news = (db: Db, lookedAt: (room: RoomId) => number = anHourAgo, asks = null) =>
	newsOf(db, ME, lookedAt, { now: NOW, asks });

describe('newsOf', () => {
	it('counts what others wrote since a room was looked at, and nothing of your own', () => {
		const db = empty();
		db.messages = [
			{ id: 'a/1', by: ADA, text: 'before', at: NOW - 2 * H, channel: 'chat' },
			{ id: 'a/2', by: ADA, text: 'after', at: NOW - H / 2, channel: 'chat' },
			{ id: 'a/3', by: ADA, text: 'after too', at: NOW - H / 4, channel: 'chat' },
			{ id: 'me/1', by: YOU, text: 'mine', at: NOW - H / 4, channel: 'chat' }
		];
		expect(news(db)).toEqual({ chat: 2 });
	});

	it('counts lines in every channel, but not one already read in its channel', () => {
		const db = empty();
		db.messages = [
			{ id: 'a/1', by: ADA, text: 'in the chat', at: NOW - H / 2, channel: 'chat' },
			{ id: 'a/2', by: ADA, text: 'read in Polls', at: NOW - H / 2, channel: 'polls' },
			{ id: 'a/3', by: ADA, text: 'new in Polls', at: NOW - H / 4, channel: 'polls' }
		];
		expect(news(db)).toEqual({ chat: 3 });
		const seen = (channel: string) => (channel === 'polls' ? NOW - H / 3 : 0);
		expect(newsOf(db, ME, anHourAgo, { now: NOW, seen })).toEqual({ chat: 2 });
	});

	it('does not count what is dated well ahead of now until its date comes', () => {
		const db = empty();
		db.messages = [
			{ id: 'a/1', by: ADA, text: 'a minute fast', at: NOW + AHEAD / 2, channel: 'chat' },
			{ id: 'a/2', by: ADA, text: 'next year', at: NOW + 365 * 24 * H, channel: 'chat' }
		];
		expect(news(db)).toEqual({ chat: 1 });
	});

	it('counts nothing that stands as a stub, from someone hidden from the member', () => {
		const db = empty();
		const hidden = { id: 'did:plc:bo', name: '' };
		db.messages = [
			{ id: 'a/1', by: ADA, text: 'hi', at: NOW - H / 2, channel: 'chat' },
			{ id: 'b/1', by: hidden, text: '', at: NOW - H / 2, channel: 'chat', veil: 'block' }
		];
		db.threads = [{ id: 'b/2', title: '', body: '', by: hidden, at: NOW - H / 2, veil: 'block' }];
		expect(news(db)).toEqual({ chat: 1 });
	});

	it('leaves out a room with nothing new', () => {
		const db = empty();
		db.messages = [{ id: 'a/1', by: ADA, text: 'old', at: NOW - 2 * H, channel: 'chat' }];
		expect(news(db)).toEqual({});
	});

	it('counts each room from when that room was looked at', () => {
		const db = empty();
		db.messages = [{ id: 'a/1', by: ADA, text: 'hi', at: NOW - H / 2, channel: 'chat' }];
		db.drawings = [{ id: 'a/2', by: ADA, at: NOW - H / 2, strokes: [] }];
		const lookedAt = (room: RoomId) => (room === 'chat' ? NOW - H / 4 : NOW - H);
		expect(news(db, lookedAt)).toEqual({ whiteboard: 1 });
	});

	it('calls nothing new in a room it does not know when was looked at', () => {
		const db = empty();
		db.messages = [{ id: 'a/1', by: ADA, text: 'hi', at: NOW - H / 2, channel: 'chat' }];
		expect(news(db, () => 0)).toEqual({});
	});

	it('counts polls with comments, and notes by when they last moved, and nothing from the closed forum', () => {
		const db = empty();
		const at = NOW - H / 2;
		db.threads = [{ id: 'a/t', title: 'T', body: 'B', by: ADA, at }];
		db.replies = [
			{ id: 'a/r', thread: 'a/t', parent: null, body: 'R', by: ADA, at },
			{ id: 'me/r', thread: 'a/t', parent: null, body: 'mine', by: YOU, at }
		];
		db.polls = [
			{
				id: 'a/p',
				question: 'Q',
				options: ['x', 'y'],
				method: 'single',
				results: 'voters',
				closes: null,
				by: ADA,
				at: NOW - 3 * H,
				votes: [{ by: 'did:plc:bo', picks: [0], at }]
			}
		];
		db.comments = [{ id: 'a/c', poll: 'a/p', body: 'C', by: ADA, at }];
		db.notes = [
			{
				id: 'a/n',
				by: ADA,
				text: 'moved',
				x: 0,
				y: 0,
				color: 'data-1',
				at: NOW - 5 * H,
				moved: at
			},
			{ id: 'c/m', by: CY, text: 'still', x: 0, y: 0, color: 'data-2', at: NOW - 5 * H, moved: 0 }
		];
		db.drawings = [{ id: 'b/d', by: BO, at, strokes: [] }];
		// The vote on the old poll is not news; the comment is.
		expect(news(db)).toEqual({ polls: 1, whiteboard: 2 });
	});

	it('counts each person once in the arcade, however many games they finished', () => {
		const db = empty();
		db.scores = [
			{ id: 'a/1', game: 'reaction', value: 250, by: ADA, at: NOW - H / 2 },
			{ id: 'a/2', game: 'reaction', value: 240, by: ADA, at: NOW - H / 3 },
			{ id: 'a/3', game: 'circle', value: 90, by: ADA, at: NOW - H / 4 },
			{ id: 'b/1', game: 'circle', value: 80, by: BO, at: NOW - H / 4 },
			{ id: 'c/1', game: 'circle', value: 70, by: CY, at: NOW - 2 * H },
			{ id: 'me/1', game: 'circle', value: 60, by: YOU, at: NOW - H / 4 }
		];
		expect(news(db)).toEqual({ arcade: 2 });
		// Looked at between Ada's games: the later ones are new, and still one.
		expect(news(db, () => NOW - 0.4 * H)).toEqual({ arcade: 2 });
	});

	it('counts each person once on the whiteboard, their drawings and notes together', () => {
		const db = empty();
		const at = NOW - H / 2;
		db.drawings = [
			{ id: 'a/1', by: ADA, at, strokes: [] },
			{ id: 'a/2', by: ADA, at: NOW - H / 3, strokes: [] },
			{ id: 'b/1', by: BO, at, strokes: [] }
		];
		db.notes = [
			{ id: 'a/n', by: ADA, text: 'hi', x: 0, y: 0, color: 'data-1', at, moved: at },
			{ id: 'c/n', by: CY, text: 'hey', x: 0, y: 0, color: 'data-1', at, moved: at }
		];
		expect(news(db)).toEqual({ whiteboard: 3 });
	});

	it('counts a new day’s question in the icebreakers, and the answers and replies to it', () => {
		const db = empty();
		db.answers = [{ id: 'a/1', prompt: 'p', text: 'A', by: ADA, at: NOW - H / 2 }];
		expect(news(db)).toEqual({ icebreakers: 1 });
		db.answerReplies = [
			{ id: 'a/r', answer: 'a/1', parent: null, body: 'R', by: ADA, at: NOW - H / 4 }
		];
		expect(news(db)).toEqual({ icebreakers: 2 });
		db.answerReplies = [];
		const yesterday = () => NOW - 30 * H;
		expect(news(db, yesterday)).toEqual({ icebreakers: 2 });
	});

	it('counts asks on the Rainshare board once it has been read, and not your own', () => {
		const asks = [
			{ at: NOW - H / 2, mine: false },
			{ at: NOW - H / 2, mine: true },
			{ at: NOW - 2 * H, mine: false }
		];
		expect(newsOf(empty(), ME, anHourAgo, { now: NOW, asks })).toEqual({ rainshare: 1 });
		expect(newsOf(empty(), ME, anHourAgo, { now: NOW })).toEqual({});
	});

	it('counts albums in the Photos room once it has been read, and not your own', () => {
		const albums = [
			{ at: NOW - H / 2, mine: false },
			{ at: NOW - H / 4, mine: false },
			{ at: NOW - H / 2, mine: true }
		];
		expect(newsOf(empty(), ME, anHourAgo, { now: NOW, albums })).toEqual({ photos: 2 });
		expect(lookedUpTo('photos', empty(), NOW, { albums: [{ at: NOW + 1000, mine: false }] })).toBe(
			NOW + 1000
		);
	});

	it('has nothing to say about the rooms that read public data', () => {
		const lookedAt = (room: RoomId) => (room === 'feed' || room === 'map' ? 1 : 0);
		expect(newsOf(empty(), ME, lookedAt, { now: NOW })).toEqual({});
	});
});

describe('lookedUpTo', () => {
	it('is now, or the latest thing in the room if a fast clock dated it a little later', () => {
		const db = empty();
		db.messages = [{ id: 'a/1', by: ADA, text: 'x', at: NOW - H, channel: 'chat' }];
		expect(lookedUpTo('chat', db, NOW)).toBe(NOW);
		db.messages.push({ id: 'me/1', by: YOU, text: 'y', at: NOW + AHEAD / 2, channel: 'chat' });
		expect(lookedUpTo('chat', db, NOW)).toBe(NOW + AHEAD / 2);
		expect(lookedUpTo('polls', db, NOW)).toBe(NOW);
	});

	it('is not taken further ahead by something dated next year', () => {
		const db = empty();
		db.messages = [{ id: 'a/1', by: ADA, text: 'x', at: NOW + 365 * 24 * H, channel: 'chat' }];
		expect(lookedUpTo('chat', db, NOW)).toBe(NOW);
	});
});

describe('how a count is shown', () => {
	it('stops counting past 99', () => {
		expect(shownCount(7)).toBe(7);
		expect(shownCount(99)).toBe(99);
		expect(shownCount(100)).toBe('99+');
	});

	it('says it in words', () => {
		expect(newWords(1)).toBe('1 new since you last looked');
		expect(newWords(140)).toBe('More than 99 new since you last looked');
	});
});

describe('what a browser keeps', () => {
	it('reads what it wrote', () => {
		const raw = JSON.stringify({ since: 10, rooms: { chat: 20, forum: 30 } });
		expect(readKept(raw)).toEqual({ since: 10, rooms: { chat: 20, forum: 30 } });
	});

	it('leaves out what is not a room or not a time', () => {
		const raw = JSON.stringify({
			since: 'x',
			rooms: { chat: 'soon', kitchen: 5, forum: -1, icebreakers: 4 }
		});
		expect(readKept(raw)).toEqual({ since: 0, rooms: { icebreakers: 4 } });
		expect(readKept('not json')).toEqual({ since: 0, rooms: {} });
		expect(readKept(null)).toEqual({ since: 0, rooms: {} });
	});

	it('puts two tabs’ looking together without either undoing the other', () => {
		const a = { since: 10, rooms: { chat: 50, forum: 20 } };
		const b = { since: 5, rooms: { chat: 40, icebreakers: 30 } };
		expect(together(a, b)).toEqual({ since: 5, rooms: { chat: 50, forum: 20, icebreakers: 30 } });
		expect(together({ since: 0, rooms: {} }, b).since).toBe(5);
	});
});

describe('what the account keeps', () => {
	const at = (h: number) => new Date(NOW + h * H).toISOString();

	it('reads a record of looking, one look a room, the later where one is named twice', () => {
		const looks = looksOf(
			{
				since: at(-48),
				rooms: [
					{ room: 'forum', at: at(-2) },
					{ room: 'chat', at: at(-5) },
					{ room: 'chat', at: at(-1) }
				]
			},
			NOW
		);
		expect(looks).toEqual({
			since: at(-48),
			rooms: [
				{ room: 'chat', at: at(-1) },
				{ room: 'forum', at: at(-2) }
			]
		});
	});

	it('leaves out what is not a look, and keeps a room this copy does not know', () => {
		const looks = looksOf(
			{
				since: 'last week',
				rooms: [
					{ room: 'chat', at: 'soon' },
					{ room: 'Not A Room!', at: at(-1) },
					{ room: 'garden', at: at(-1) },
					null,
					'icebreakers'
				]
			},
			NOW
		);
		expect(looks).toEqual({ rooms: [{ room: 'garden', at: at(-1) }] });
		expect(looksOf({ rooms: [] }, NOW)).toBeUndefined();
		expect(looksOf('chat', NOW)).toBeUndefined();
		expect(looksOf([], NOW)).toBeUndefined();
	});

	it('leaves out a look dated further ahead than a fast clock explains', () => {
		const looks = looksOf(
			{
				since: at(24 * 365),
				rooms: [
					{ room: 'chat', at: new Date(NOW + AHEAD).toISOString() },
					{ room: 'forum', at: at(24 * 365) }
				]
			},
			NOW
		);
		expect(looks).toEqual({ rooms: [{ room: 'chat', at: new Date(NOW + AHEAD).toISOString() }] });
	});

	it('puts two devices’ looking together without either undoing the other', () => {
		const phone = { since: at(-10), rooms: [{ room: 'chat', at: at(-1) }] };
		const laptop = {
			since: at(-30),
			rooms: [
				{ room: 'chat', at: at(-3) },
				{ room: 'icebreakers', at: at(-2) }
			]
		};
		const both = {
			since: at(-30),
			rooms: [
				{ room: 'chat', at: at(-1) },
				{ room: 'icebreakers', at: at(-2) }
			]
		};
		expect(laterLooks(phone, laptop)).toEqual(both);
		expect(laterLooks(laptop, phone)).toEqual(both);
		expect(laterLooks(undefined, phone)).toBe(phone);
		expect(laterLooks({ rooms: [] }, phone)?.since).toBe(phone.since);
	});

	it('turns between what the browser keeps and what the account keeps', () => {
		const kept = { since: NOW - 30 * H, rooms: { chat: NOW - H, icebreakers: NOW - 2 * H } };
		const looks = looksFrom(kept);
		expect(looks).toEqual({
			since: at(-30),
			rooms: [
				{ room: 'chat', at: at(-1) },
				{ room: 'icebreakers', at: at(-2) }
			]
		});
		expect(keptOf(looks)).toEqual(kept);
		// A room this copy does not know stays in the account, not in the browser.
		expect(keptOf({ rooms: [{ room: 'garden', at: at(-1) }] })).toEqual({ since: 0, rooms: {} });
	});

	it('knows when the account is behind this browser', () => {
		const kept = { since: NOW - 30 * H, rooms: { chat: NOW - H } };
		expect(ahead(kept, undefined)).toBe(true);
		expect(ahead(kept, { rooms: [{ room: 'chat', at: at(-2) }] })).toBe(true);
		expect(ahead(kept, { rooms: [{ room: 'chat', at: at(-1) }] })).toBe(false);
		// Having begun keeping track is not by itself worth writing.
		expect(ahead({ since: NOW, rooms: {} }, undefined)).toBe(false);
	});
});
