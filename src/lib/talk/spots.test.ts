import { describe, expect, it } from 'vitest';
import type { Message, Poll, Reply, Thread } from '#lib/data/types.ts';
import { anchorOf } from '#lib/forum/tree.ts';
import {
	labelOf,
	lineAnchor,
	lineHref,
	pollHref,
	replyHref,
	spotOf,
	threadHref,
	type Known
} from './spots.ts';

const HOME = 'https://simcluster.example';
const homes = [HOME, 'http://127.0.0.1:5173'];

const ada = { id: 'did:plc:ada', name: 'Ada' };
const bo = { id: 'did:plc:bo', name: 'Bo' };
const line: Message = { id: 'did:plc:ada/3lline', by: ada, text: 'Meet at the arcade?', at: 1 };
const thread: Thread = { id: 'did:plc:bo/3lthread', title: 'Where next', body: '', by: bo, at: 1 };
const reply: Reply = {
	id: 'did:plc:ada/3lreply',
	thread: thread.id,
	parent: null,
	body: 'Here',
	by: ada,
	at: 2
};
const poll: Poll = {
	id: 'did:plc:bo/3lpoll',
	question: 'Tea or coffee?',
	options: ['Tea', 'Coffee'],
	method: 'single',
	results: 'voters',
	closes: null,
	by: bo,
	at: 1,
	votes: []
};
const known: Known = {
	messages: [line],
	threads: [thread],
	replies: [reply],
	polls: [poll],
	questions: []
};
const nothing: Known = { messages: [], threads: [], replies: [], polls: [], questions: [] };

const spot = (path: string) => spotOf(`${HOME}${path}`, homes);

describe('spotOf', () => {
	it('reads only links to this site, on either of its origins', () => {
		expect(spotOf('https://example.org/forum', homes)).toBeNull();
		expect(spotOf('https://simcluster.example.evil.org/chat', homes)).toBeNull();
		expect(spotOf('http://127.0.0.1:5173/chat', homes)?.room?.id).toBe('chat');
		expect(spotOf('not a link', homes)).toBeNull();
	});

	it('reads a room, Home and the pages that are not rooms', () => {
		expect(spot('/arcade')).toMatchObject({ room: { id: 'arcade' }, what: { kind: 'room' } });
		expect(spot('/')).toMatchObject({ room: null, what: { kind: 'home' }, path: '/' });
		expect(spot('/about')).toMatchObject({ room: null, what: { kind: 'page', name: 'About' } });
		expect(spot('/group')?.what).toEqual({ kind: 'page', name: 'The group' });
	});

	it('leaves alone what is on the site but is not a place', () => {
		expect(spot('/og/chat.png')).toBeNull();
		expect(spot('/oauth/callback')).toBeNull();
		expect(spot('/about/more')).toBeNull();
	});

	it('reads a line in the chat, a thread, and a reply in one', () => {
		expect(spot(lineHref(line.id))?.what).toEqual({ kind: 'line', anchor: lineAnchor(line.id) });
		expect(spot(threadHref(thread.id))?.what).toEqual({ kind: 'thread', id: thread.id });
		expect(spot(replyHref(thread.id, reply.id))?.what).toEqual({
			kind: 'reply',
			thread: thread.id,
			anchor: anchorOf(reply.id)
		});
	});

	it('reads an id however its address was written: encoded, or as it is', () => {
		const encoded = `/forum?thread=${encodeURIComponent(thread.id)}`;
		expect(spot(encoded)?.what).toEqual({ kind: 'thread', id: thread.id });
		expect(threadHref(thread.id)).toBe('/forum?thread=did:plc:bo/3lthread');
	});

	it('reads polls, questions, games, accounts, posts, asks and landmarks', () => {
		expect(spot(pollHref(poll.id))?.what).toEqual({ kind: 'poll', id: poll.id });
		expect(spot('/icebreakers?q=p12')?.what).toEqual({ kind: 'question', id: 'p12' });
		expect(spot('/arcade/circle')?.what).toEqual({ kind: 'game', game: 'circle' });
		expect(spot('/directory/ada.example.com')?.what).toEqual({
			kind: 'account',
			account: 'ada.example.com'
		});
		expect(spot('/feed?post=did:plc:ada/3lpost')?.what).toEqual({ kind: 'post' });
		expect(spot('/rainshare?ask=did:plc:ada/3lask')?.what).toEqual({ kind: 'ask' });
		expect(spot('/landmarks/museum?piece=x')).toMatchObject({
			room: { id: 'landmarks' },
			sub: { id: 'museum' },
			what: { kind: 'room' }
		});
	});

	it('keeps the path, the query and the hash, to go to in the tab', () => {
		expect(spot(replyHref(thread.id, reply.id))?.path).toBe(replyHref(thread.id, reply.id));
	});
});

describe('labelOf', () => {
	const label = (path: string, from: Known = known) => labelOf(spot(path)!, from);

	it('names a room by itself, in its own ink', () => {
		expect(label('/arcade')).toEqual({ where: null, what: 'Arcade', ink: 'var(--room-arcade)' });
		expect(label('/landmarks/museum')).toEqual({
			where: null,
			what: 'Museum',
			ink: 'var(--data-1)'
		});
		expect(label('/')).toMatchObject({ where: null, what: 'Home' });
	});

	it('names what is in a room by what it is, after the room', () => {
		expect(label(lineHref(line.id))).toEqual({
			where: 'Chat',
			what: 'Ada: Meet at the arcade?',
			ink: 'var(--room-chat)'
		});
		expect(label(threadHref(thread.id))).toMatchObject({ where: 'Forum', what: 'Where next' });
		expect(label(replyHref(thread.id, reply.id)).what).toBe('Ada’s reply in “Where next”');
		expect(label(pollHref(poll.id)).what).toBe('Tea or coffee?');
		expect(label('/arcade/circle')).toMatchObject({ where: 'Arcade', what: 'Perfect circle' });
		expect(label('/directory/ada.example.com').what).toBe('@ada.example.com');
	});

	it('names what the rooms do not have by what kind of thing it is', () => {
		expect(label(lineHref(line.id), nothing).what).toBe('A line');
		expect(label(threadHref(thread.id), nothing).what).toBe('A thread');
		expect(label(replyHref(thread.id, reply.id), nothing).what).toBe('A reply');
		expect(label(pollHref(poll.id), nothing).what).toBe('A poll');
		expect(label('/arcade/constructor').what).toBe('A game');
		expect(label('/directory/did:plc:ada').what).toBe('An account');
	});
});
