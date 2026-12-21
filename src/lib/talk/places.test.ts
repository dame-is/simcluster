import { describe, expect, it } from 'vitest';
import type { Poll, Thread } from '#lib/data/types.ts';
import { completePlace, placingAt, suggestPlaces } from './places.ts';
import { pollHref, type Known } from './spots.ts';

const ORIGIN = 'https://simcluster.example';
const bo = { id: 'did:plc:bo', name: 'Bo' };
const thread = (id: string, title: string, at: number): Thread => ({
	id: `did:plc:bo/${id}`,
	title,
	body: '',
	by: bo,
	at
});
const poll: Poll = {
	id: 'did:plc:bo/3lpoll',
	question: 'Where should the meetup be?',
	options: ['Here', 'There'],
	method: 'single',
	results: 'voters',
	closes: null,
	by: bo,
	at: 5,
	votes: []
};
const known: Known = {
	messages: [],
	threads: [thread('3la', 'Arcade high scores', 1), thread('3lb', 'Where next', 2)],
	replies: [
		{ id: 'did:plc:ada/3lr', thread: 'did:plc:bo/3la', parent: null, body: '', by: bo, at: 9 }
	],
	polls: [poll],
	questions: [],
	answers: [],
	answerReplies: []
};

describe('placingAt', () => {
	it('finds a # and the word after it, where a word starts', () => {
		expect(placingAt('see #for', 8)).toEqual({ start: 4, end: 8, query: 'for' });
		expect(placingAt('#', 1)).toEqual({ start: 0, end: 1, query: '' });
		expect(placingAt('(#arc) x', 5)).toEqual({ start: 1, end: 5, query: 'arc' });
	});

	it('takes the whole word the caret is in', () => {
		expect(placingAt('#forum later', 3)).toEqual({ start: 0, end: 6, query: 'forum' });
	});

	it('leaves a # in the middle of a word or an address alone', () => {
		expect(placingAt('a#b', 3)).toBeNull();
		expect(placingAt('https://x.org/forum#reply-1', 27)).toBeNull();
		expect(placingAt('#forum and', 10)).toBeNull();
	});
});

describe('completePlace', () => {
	it('writes the address over the # and its word, with a space after', () => {
		const text = 'look at #whe please';
		const out = completePlace(text, placingAt(text, 12)!, `${ORIGIN}/forum?thread=x`);
		expect(out.text).toBe(`look at ${ORIGIN}/forum?thread=x please`);
		expect(out.caret).toBe(`look at ${ORIGIN}/forum?thread=x `.length);
	});
});

describe('suggestPlaces', () => {
	const names = (query: string) =>
		suggestPlaces(query, known, ORIGIN).map((p) => `${p.kind}: ${p.label.what}`);

	it('lists the latest polls first with nothing typed, then the rooms', () => {
		expect(names('').slice(0, 5)).toEqual([
			'Poll: Where should the meetup be?',
			'Room: Chat',
			'Room: Feed',
			'Room: Listening room',
			'Room: redth.at'
		]);
	});

	it('puts a room before what is in it, when both start with what is typed', () => {
		const asked: Known = { ...known, polls: [{ ...poll, question: 'Arcade night, when?' }] };
		const found = suggestPlaces('arc', asked, ORIGIN).map((p) => `${p.kind}: ${p.label.what}`);
		expect(found).toEqual(['Room: Arcade', 'Poll: Arcade night, when?']);
	});

	it('doesn’t offer a poll that stands as a stub', () => {
		const veiled: Known = { ...known, polls: [{ ...poll, veil: 'block' as const }] };
		expect(suggestPlaces('', veiled, ORIGIN).map((p) => p.kind)).not.toContain('Poll');
	});

	it('offers neither the forum, which has closed, nor its threads', () => {
		expect(known.threads.length).toBeGreaterThan(0);
		expect(names('forum')).toEqual([]);
		expect(names('where next')).toEqual([]);
	});

	it('finds a poll or a game by any word of its name', () => {
		expect(names('where')).toEqual(['Poll: Where should the meetup be?']);
		expect(names('meetup')).toEqual(['Poll: Where should the meetup be?']);
		expect(names('circle')).toEqual(['Game: Perfect circle']);
		expect(names('museum')).toEqual(['Landmarks: Museum']);
	});

	it('gives each the address a spot is read from', () => {
		const [place] = suggestPlaces('meetup', known, ORIGIN);
		expect(place.path).toBe(pollHref(poll.id));
		expect(place.label).toMatchObject({ where: 'Polls', ink: 'var(--room-polls)' });
	});

	it('lists nothing for a word that names no place', () => {
		expect(names('eurovision')).toEqual([]);
	});
});
