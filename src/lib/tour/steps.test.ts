import { describe, expect, it } from 'vitest';
import type { Db } from '#lib/data/types.ts';
import { ALL_ROOMS, roomById, UNDER_CONSTRUCTION } from '#lib/rooms.ts';
import {
	DATE_AHEAD,
	doneIn,
	goesNow,
	isOut,
	joinTours,
	nextOf,
	nextRoom,
	NO_TOUR,
	progressOf,
	readTour,
	TASKS,
	tourAhead,
	tourOf,
	TOUR_ROOMS
} from './steps.ts';

const ME = 'did:plc:me';
const ADA = { id: 'did:plc:ada', name: 'Ada' };
const YOU = { id: ME, name: 'You' };
const NOW = Date.parse('2026-12-21T12:00:00Z');
const iso = (ms: number) => new Date(ms).toISOString();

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
	reactions: []
});

describe('the way round', () => {
	it('goes into every room once', () => {
		// The rooms inside rooms too: the Whiteboard, in Create, is still a room to go into.
		expect([...TOUR_ROOMS].sort()).toEqual(ALL_ROOMS.map((room) => room.id).sort());
	});

	it('sends each thing to a room there is, and to a page under it', () => {
		for (const task of TASKS) {
			if (task.room) {
				expect(TOUR_ROOMS).toContain(task.room);
				expect(task.path).toBe(roomById(task.room)?.path);
			}
		}
		expect(new Set(TASKS.map((task) => task.id)).size).toBe(TASKS.length);
	});

	it('goes into the Icebreakers, Tangled and Rainshare without asking for anything there', () => {
		expect(TOUR_ROOMS).toContain('icebreakers');
		expect(TOUR_ROOMS).toContain('forge');
		const rooms = TASKS.map((task) => task.room);
		expect(rooms).not.toContain('icebreakers');
		expect(rooms).not.toContain('forge');
		expect(rooms).not.toContain('rainshare');
	});
});

describe('doneIn', () => {
	it('finds nothing in empty rooms', () => {
		expect(doneIn(empty(), ME)).toEqual([]);
	});

	it('finds only what was written by me', () => {
		const db = empty();
		db.messages.push({ id: 'a', by: ADA, text: 'hi', at: NOW, channel: 'chat' });
		db.answers.push({ id: 'b', prompt: 'p', text: 'yes', by: ADA, at: NOW });
		expect(doneIn(db, ME)).toEqual([]);
		db.messages.push({ id: 'c', by: YOU, text: 'hello', at: NOW, channel: 'polls' });
		expect(doneIn(db, ME)).toEqual(['chat']);
	});

	it('counts a vote on anyone’s poll, a score, and a drawing or a note, but not an answer', () => {
		const db = empty();
		db.polls.push({
			id: 'p',
			question: 'Tea?',
			options: ['Yes', 'No'],
			method: 'single',
			results: 'voters',
			closes: null,
			by: ADA,
			at: NOW,
			votes: [{ by: ME, picks: [0] }]
		});
		db.scores.push({ id: 's', game: 'circle', value: 90, by: YOU, at: NOW });
		db.answers.push({ id: 'a', prompt: 'p', text: 'Blue', by: YOU, at: NOW });
		db.notes.push({
			id: 'n',
			by: YOU,
			text: 'hi',
			x: 0,
			y: 0,
			color: 'data-1',
			at: NOW,
			moved: NOW
		});
		expect(doneIn(db, ME).sort()).toEqual(['score', 'vote', 'whiteboard']);
	});
});

describe('progress and what comes next', () => {
	it('starts with the chat, and with saying something there once in it', () => {
		const start = progressOf(new Set(), new Set());
		expect(start.seen).toBe(0);
		expect(start.finished).toBe(false);
		expect(nextOf(start, null)).toMatchObject({ kind: 'room', room: { id: 'chat' } });
		const inChat = progressOf(new Set(['chat']), new Set());
		expect(nextOf(inChat, 'chat')).toMatchObject({ kind: 'here', task: { id: 'chat' } });
		// Away from the chat, the next room in the order.
		expect(nextOf(inChat, null)).toMatchObject({ kind: 'room', room: { id: 'icebreakers' } });
	});

	it('moves on from a room once its thing is done', () => {
		const p = progressOf(new Set(['chat']), new Set(['chat']));
		expect(nextOf(p, 'chat')).toMatchObject({ kind: 'room', room: { id: 'icebreakers' } });
	});

	it('turns to what is left to do once every room has been gone into', () => {
		const p = progressOf(new Set(TOUR_ROOMS), new Set(['chat']));
		const next = nextOf(p, null);
		expect(next).toMatchObject({ kind: 'task', task: { id: 'vote' } });
		expect(nextRoom(next)).toBe('polls');
		expect(
			nextRoom(
				nextOf(
					progressOf(new Set(TOUR_ROOMS), new Set(['chat', 'vote', 'score', 'whiteboard'])),
					null
				)
			)
		).toBe(null);
	});

	it('is finished with every room and every thing, and suggests nothing then', () => {
		const p = progressOf(new Set(TOUR_ROOMS), new Set(TASKS.map((t) => t.id)));
		expect(p.finished).toBe(true);
		expect(p.seen).toBe(p.rooms.length);
		expect(p.done).toBe(TASKS.length);
		expect(nextOf(p, 'chat')).toBe(null);
	});

	it('leaves out the rooms still being built, so the tour can be finished without them', () => {
		const p = progressOf(new Set(), new Set());
		for (const id of UNDER_CONSTRUCTION) {
			expect(p.rooms.map((r) => r.room.id)).not.toContain(id);
		}
		// A page of a room can be listed too (Create's Music), which is no room of the tour's.
		const unbuilt = TOUR_ROOMS.filter((id) => UNDER_CONSTRUCTION.has(id));
		expect(p.rooms.length).toBe(TOUR_ROOMS.length - unbuilt.length);
		const built = TOUR_ROOMS.filter((id) => !UNDER_CONSTRUCTION.has(id));
		expect(progressOf(new Set(built), new Set(TASKS.map((t) => t.id))).finished).toBe(true);
	});

	it('ignores ids it does not know', () => {
		const p = progressOf(new Set(['chat', 'basement']), new Set(['juggle']));
		expect(p.seen).toBe(1);
		expect(p.done).toBe(0);
	});

	it('leaves out an answer or a suggestion ticked off when the list asked for them', () => {
		const p = progressOf(new Set(TOUR_ROOMS), new Set(['icebreaker', 'suggest']));
		expect(p.done).toBe(0);
		expect(nextOf(p, 'icebreakers')).toMatchObject({ kind: 'task', task: { id: 'chat' } });
		expect(nextOf(p, 'forge')).toMatchObject({ kind: 'task', task: { id: 'chat' } });
	});
});

describe('what is kept', () => {
	it('reads a record, leaving out what is not an id or a date', () => {
		const got = tourOf(
			{
				rooms: ['chat', 'chat', 'Not An Id', 7, 'cellar'],
				tasks: 'chat',
				greeted: 'yesterday-ish',
				putAway: iso(NOW - 1000)
			},
			NOW
		);
		expect(got).toEqual({ rooms: ['cellar', 'chat'], tasks: [], putAway: iso(NOW - 1000) });
		expect(tourOf(null)).toBeUndefined();
		expect(tourOf(['chat'])).toBeUndefined();
	});

	it('leaves out a date further ahead than a fast clock explains', () => {
		const got = tourOf({ rooms: [], tasks: [], putAway: iso(NOW + DATE_AHEAD * 2) }, NOW);
		expect(got?.putAway).toBeUndefined();
		expect(tourOf({ rooms: [], tasks: [], putAway: iso(NOW + 1000) }, NOW)?.putAway).toBe(
			iso(NOW + 1000)
		);
	});

	it('reads nothing from nothing, or from something broken', () => {
		expect(readTour(null)).toEqual(NO_TOUR);
		expect(readTour('{not json')).toEqual(NO_TOUR);
		expect(readTour(JSON.stringify({ rooms: ['map'], tasks: [] }), NOW)).toEqual({
			rooms: ['map'],
			tasks: []
		});
	});

	it('puts two together without losing anything either had', () => {
		const a = {
			rooms: ['chat'],
			tasks: ['chat'],
			greeted: iso(NOW - 5000),
			putAway: iso(NOW - 3000)
		};
		const b = {
			rooms: ['map', 'cellar'],
			tasks: [],
			greeted: iso(NOW - 9000),
			broughtBack: iso(NOW - 1000)
		};
		expect(joinTours(a, b)).toEqual({
			rooms: ['cellar', 'chat', 'map'],
			tasks: ['chat'],
			greeted: iso(NOW - 9000),
			putAway: iso(NOW - 3000),
			broughtBack: iso(NOW - 1000)
		});
		expect(joinTours(undefined, b)).toBe(b);
		expect(joinTours(a, undefined)).toBe(a);
	});

	it('keeps when notifications were first answered, from whichever device', () => {
		const none = { rooms: [], tasks: [] };
		const early = { ...none, notices: '2026-12-01T10:00:00.000Z' };
		const late = { ...none, notices: '2026-12-02T10:00:00.000Z' };
		expect(tourOf(early)).toEqual(early);
		expect(tourOf({ ...none, notices: 'yes' })).toEqual(none);
		expect(joinTours(early, late)).toEqual(early);
		expect(joinTours(none, late)).toEqual(late);
		expect(tourAhead(early, none)).toBe(true);
		expect(tourAhead(none, early)).toBe(false);
	});

	it('knows when one is ahead of the other', () => {
		const theirs = { rooms: ['chat', 'map'], tasks: ['chat'], greeted: iso(NOW - 5000) };
		expect(tourAhead({ rooms: ['map'], tasks: [] }, theirs)).toBe(false);
		expect(tourAhead({ rooms: ['map', 'feed'], tasks: [] }, theirs)).toBe(true);
		expect(tourAhead({ rooms: [], tasks: ['vote'] }, theirs)).toBe(true);
		expect(tourAhead({ rooms: [], tasks: [], greeted: iso(NOW - 9000) }, theirs)).toBe(true);
		expect(tourAhead({ rooms: [], tasks: [], greeted: iso(NOW - 1000) }, theirs)).toBe(false);
		expect(tourAhead({ rooms: [], tasks: [], putAway: iso(NOW) }, theirs)).toBe(true);
		expect(tourAhead(NO_TOUR, undefined)).toBe(false);
		expect(tourAhead({ rooms: ['chat'], tasks: [] }, undefined)).toBe(true);
	});

	it('puts itself away once it is all done, unless it was finished and brought back', () => {
		const back = { rooms: [], tasks: [], putAway: iso(NOW), broughtBack: iso(NOW + 1) };
		expect(goesNow(NO_TOUR, false, true)).toBe(false);
		expect(goesNow(NO_TOUR, true, true)).toBe(true);
		// Finished before the page opened, and never brought back.
		expect(goesNow(NO_TOUR, true, false)).toBe(true);
		expect(goesNow(back, true, false)).toBe(false);
		// Put away and brought back part of the way round, and finished now.
		expect(goesNow(back, true, true)).toBe(true);
		// Away already.
		expect(goesNow({ rooms: [], tasks: [], putAway: iso(NOW) }, true, true)).toBe(false);
	});

	it('is out until put away, and again once brought back after that', () => {
		expect(isOut(NO_TOUR)).toBe(true);
		expect(isOut({ rooms: [], tasks: [], putAway: iso(NOW) })).toBe(false);
		expect(isOut({ rooms: [], tasks: [], putAway: iso(NOW), broughtBack: iso(NOW - 1) })).toBe(
			false
		);
		expect(isOut({ rooms: [], tasks: [], putAway: iso(NOW), broughtBack: iso(NOW + 1) })).toBe(
			true
		);
	});
});
