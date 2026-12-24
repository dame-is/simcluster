import { describe, expect, it } from 'vitest';
import { tid } from '#lib/atproto/tid.ts';
import { blank } from '#lib/create/tape.ts';
import {
	CHAT_LINES,
	type Answer,
	type AnswerReply,
	type Message,
	type Poll,
	type Reply,
	type Thread
} from '#lib/data/types.ts';
import { anchorOf } from '#lib/forum/tree.ts';
import {
	answerAnchor,
	answerHref,
	answerReplyHref,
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
const line: Message = {
	id: 'did:plc:ada/3lline',
	by: ada,
	text: 'Meet at the arcade?',
	at: 1,
	channel: 'chat'
};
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
const answer: Answer = {
	id: 'did:plc:bo/rabbit-hole',
	prompt: 'rabbit-hole',
	text: 'Moss',
	by: bo,
	at: 1
};
const answerReply: AnswerReply = {
	id: 'did:plc:ada/3lar',
	answer: answer.id,
	parent: null,
	body: 'Which moss?',
	by: ada,
	at: 2
};
const known: Known = {
	messages: [line],
	threads: [thread],
	replies: [reply],
	polls: [poll],
	questions: [],
	answers: [answer],
	answerReplies: [answerReply]
};
const nothing: Known = {
	messages: [],
	threads: [],
	replies: [],
	polls: [],
	questions: [],
	answers: [],
	answerReplies: []
};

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
		expect(spot('/settings')?.what).toEqual({ kind: 'page', name: 'Settings' });
		expect(spot('/notifications')?.what).toEqual({ kind: 'page', name: 'Notifications' });
		expect(spot('/group')?.what).toEqual({ kind: 'page', name: 'The group' });
	});

	it('leaves alone what is on the site but is not a place', () => {
		expect(spot('/og/chat.png')).toBeNull();
		expect(spot('/oauth/callback')).toBeNull();
		expect(spot('/about/more')).toBeNull();
	});

	it('reads a line in the chat, a thread, and a reply in one', () => {
		expect(spot(lineHref(line.id))?.what).toEqual({
			kind: 'line',
			anchor: lineAnchor(line.id),
			channel: 'chat'
		});
		expect(spot(threadHref(thread.id))?.what).toEqual({ kind: 'thread', id: thread.id });
		expect(spot(replyHref(thread.id, reply.id))?.what).toEqual({
			kind: 'reply',
			thread: thread.id,
			anchor: anchorOf(reply.id)
		});
	});

	it('reads a room’s channel in the chat, and a line in one', () => {
		expect(lineHref(line.id, 'polls')).toBe('/chat?channel=polls#line-did_plc_ada~3lline');
		expect(spot(lineHref(line.id, 'polls'))?.what).toEqual({
			kind: 'line',
			anchor: lineAnchor(line.id),
			channel: 'polls'
		});
		expect(spot('/chat?channel=polls')?.what).toEqual({ kind: 'channel', channel: 'polls' });
		// The forum has closed, and its channel with it.
		expect(spot('/chat?channel=forum')?.what).toEqual({ kind: 'room' });
		// The chat room's own channel, or one there is no room for, is the chat room.
		expect(spot('/chat?channel=chat')?.what).toEqual({ kind: 'room' });
		expect(spot('/chat?channel=nowhere')?.what).toEqual({ kind: 'room' });
	});

	it('reads an id however its address was written: encoded, or as it is', () => {
		const encoded = `/forum?thread=${encodeURIComponent(thread.id)}`;
		expect(spot(encoded)?.what).toEqual({ kind: 'thread', id: thread.id });
		expect(threadHref(thread.id)).toBe('/forum?thread=did:plc:bo/3lthread');
	});

	it('keeps an account as it was written when its address can’t be decoded', () => {
		expect(spot('/directory/100%')?.what).toEqual({ kind: 'account', account: '100%' });
		expect(spot('/directory/%zz')?.what).toEqual({ kind: 'account', account: '%zz' });
		expect(spot('/directory/did%3Aplc%3Aada')?.what).toEqual({
			kind: 'account',
			account: 'did:plc:ada'
		});
	});

	it('reads polls, questions, games, accounts, posts, asks and landmarks', () => {
		expect(spot(pollHref(poll.id))?.what).toEqual({ kind: 'poll', id: poll.id });
		expect(spot('/icebreakers?q=p12')?.what).toEqual({ kind: 'question', id: 'p12' });
		expect(spot(answerHref('rabbit-hole', answer.id))?.what).toEqual({
			kind: 'answer',
			question: 'rabbit-hole',
			anchor: answerAnchor(answer.id)
		});
		expect(answerHref('rabbit-hole', answer.id)).toBe(
			'/icebreakers?q=rabbit-hole#answer-did_plc_bo~rabbit-hole'
		);
		expect(spot(answerReplyHref('rabbit-hole', answerReply.id))?.what).toEqual({
			kind: 'answer-reply',
			question: 'rabbit-hole',
			anchor: 'reply-did_plc_ada~3lar'
		});
		expect(spot('/arcade/circle')?.what).toEqual({ kind: 'game', game: 'circle' });
		expect(spot('/directory/ada.example.com')?.what).toEqual({
			kind: 'account',
			account: 'ada.example.com'
		});
		expect(spot('/feed?post=did:plc:ada/3lpost')?.what).toEqual({ kind: 'post' });
		expect(spot('/rainshare?ask=did:plc:ada/3lask')?.what).toEqual({ kind: 'ask' });
		expect(spot('/grain?album=did:plc:ada/3lalb')?.what).toEqual({ kind: 'album' });
		expect(spot('/create/music?tape=zAbC-_9')).toMatchObject({
			room: { id: 'whiteboard' },
			sub: { id: 'music' },
			what: { kind: 'tape' },
			path: '/create/music?tape=zAbC-_9'
		});
		expect(spot('/create')?.what).toEqual({ kind: 'room' });
		expect(spot('/create?tape=zAbC-_9')?.what).toEqual({ kind: 'room' });
		expect(spot('/landmarks/museum?piece=x')).toMatchObject({
			room: { id: 'landmarks' },
			sub: { id: 'museum' },
			what: { kind: 'room' }
		});
	});

	it('reads a link to where a room was as one to where it is now', () => {
		expect(spot('/forge?blob=src/lib/rooms.ts#L12')).toMatchObject({
			room: { id: 'forge' },
			path: '/tangled?blob=src/lib/rooms.ts#L12'
		});
		expect(spot('/forge')?.path).toBe('/tangled');
		expect(spot('/tangled?issues')?.path).toBe('/tangled?issues');
		expect(spot('/forgery')).toBeNull();
		expect(spot('/photos?album=did:plc:ada/3lalb')).toMatchObject({
			room: { id: 'photos' },
			what: { kind: 'album' },
			path: '/grain?album=did:plc:ada/3lalb'
		});
		expect(spot('/photos')?.path).toBe('/grain');
	});

	it('keeps the path, the query and the hash, to go to in the tab', () => {
		expect(spot(replyHref(thread.id, reply.id))?.path).toBe(replyHref(thread.id, reply.id));
	});
});

describe('labelOf', () => {
	const label = (path: string, from: Known = known, settled = false) =>
		labelOf(spot(path)!, from, settled);

	it('names a room by itself, in its own ink', () => {
		expect(label('/arcade')).toEqual({
			where: null,
			what: 'Arcade',
			ink: 'var(--room-arcade)',
			gone: false
		});
		expect(label('/landmarks/museum')).toEqual({
			where: null,
			what: 'Museum',
			ink: 'var(--data-1)',
			gone: false
		});
		expect(label('/')).toMatchObject({ where: null, what: 'Home' });
	});

	it('names a tape in a link as a tape, in Music’s ink, without opening it out', () => {
		expect(label('/create/music?tape=zAbC-_9')).toEqual({
			where: 'Music',
			what: 'A tape',
			ink: 'var(--data-2)',
			gone: false
		});
	});

	it('names a tape on the group’s shelf by its name and who put it up', () => {
		const id = 'did:plc:bo/3ltapeaaaaaaa';
		const path = `/create/music?shelf=${encodeURIComponent(id)}`;
		expect(spot(path)?.what).toEqual({ kind: 'tape', shelf: id });
		const entry = {
			id,
			by: bo,
			at: 1,
			changed: 1,
			tape: blank('3ltapeaaaaaaa', 1, 'Night bus'),
			from: null
		};
		expect(label(path, { ...known, tapes: [entry] })).toEqual({
			where: 'Music',
			what: '“Night bus” by Bo',
			ink: 'var(--data-2)',
			gone: false
		});
		// Not read yet, it is a tape; once the rooms have been read through, it is gone.
		expect(label(path).what).toBe('A tape');
		expect(label(path, known, true)).toMatchObject({
			what: 'Tape not on the shelf now',
			gone: true
		});
	});

	it('names Create and the Whiteboard in it, and reads a link to where the board was as one to where it is', () => {
		expect(label('/create')).toEqual({
			where: null,
			what: 'Create',
			ink: 'var(--room-whiteboard)',
			gone: false
		});
		expect(label('/create/whiteboard')).toEqual({
			where: null,
			what: 'Whiteboard',
			ink: 'var(--data-1)',
			gone: false
		});
		expect(spot('/whiteboard')).toMatchObject({
			room: { id: 'whiteboard' },
			sub: { id: 'board' },
			path: '/create/whiteboard'
		});
		expect(label('/whiteboard').what).toBe('Whiteboard');
		expect(spot('/tangled')?.path).toBe('/tangled');
		expect(spot('/forge?new=problem')?.path).toBe('/tangled?new=problem');
	});

	it('names what is in a room by what it is, after the room', () => {
		expect(label(lineHref(line.id))).toEqual({
			where: 'Chat',
			what: 'Ada: Meet at the arcade?',
			ink: 'var(--room-chat)',
			gone: false
		});
		expect(label(threadHref(thread.id))).toMatchObject({ where: 'Forum', what: 'Where next' });
		expect(label(replyHref(thread.id, reply.id)).what).toBe('Ada’s reply in “Where next”');
		expect(label(pollHref(poll.id)).what).toBe('Tea or coffee?');
		expect(label(answerHref('rabbit-hole', answer.id))).toMatchObject({
			where: 'Icebreakers',
			what: 'Bo’s answer to “What is the last rabbit hole you fell down?”'
		});
		expect(label(answerReplyHref('rabbit-hole', answerReply.id))).toMatchObject({
			where: 'Icebreakers',
			what: 'Ada’s reply under Bo’s answer to “What is the last rabbit hole you fell down?”'
		});
		expect(label('/arcade/circle')).toMatchObject({ where: 'Arcade', what: 'Perfect circle' });
		expect(label('/directory/ada.example.com').what).toBe('@ada.example.com');
	});

	it('names what stands as a stub only as hidden, with nothing of what it says', () => {
		const veiled: Known = {
			...known,
			messages: [{ ...line, text: '', by: { ...ada, name: '' }, veil: 'block' }],
			threads: [{ ...thread, veil: 'mute' }],
			replies: [{ ...reply, veil: 'block' }],
			polls: [{ ...poll, veil: 'mute' }]
		};
		expect(label(lineHref(line.id), veiled)).toMatchObject({ what: 'A hidden line', gone: false });
		expect(label(threadHref(thread.id), veiled).what).toBe('A hidden thread');
		expect(label(replyHref(thread.id, reply.id), veiled).what).toBe(
			'A hidden reply in a hidden thread'
		);
		expect(label(pollHref(poll.id), veiled).what).toBe('A hidden poll');
	});

	it('names a room’s channel, and a line in one, by whose chat it is', () => {
		const inPolls: Message = { ...line, id: 'did:plc:ada/3lpolls', channel: 'polls' };
		const withPolls = { ...known, messages: [line, inPolls] };
		expect(label('/chat?channel=polls')).toEqual({
			where: null,
			what: 'Polls chat',
			ink: 'var(--room-chat)',
			gone: false
		});
		expect(label(lineHref(inPolls.id, 'polls'), withPolls)).toMatchObject({
			where: 'Polls chat',
			what: 'Ada: Meet at the arcade?'
		});
		// The line knows its own channel, whatever the address says.
		expect(label(lineHref(inPolls.id), withPolls).where).toBe('Polls chat');
		expect(label(lineHref(inPolls.id, 'polls'), nothing, true)).toMatchObject({
			where: 'Polls chat',
			what: 'Line not found',
			gone: true
		});
	});

	it('names what the rooms do not have by its kind while they are still being read', () => {
		for (const path of [
			lineHref(line.id),
			threadHref(thread.id),
			replyHref(thread.id, reply.id),
			pollHref(poll.id)
		]) {
			expect(label(path, nothing).gone).toBe(false);
		}
		expect(label(lineHref(line.id), nothing).what).toBe('A line');
		expect(label(threadHref(thread.id), nothing).what).toBe('A thread');
		expect(label(replyHref(thread.id, reply.id), nothing).what).toBe('A reply');
		expect(label(pollHref(poll.id), nothing).what).toBe('A poll');
		expect(label('/directory/did:plc:ada').what).toBe('An account');
	});

	it('says what is gone once the rooms have been read through', () => {
		const gone = (path: string, from: Known = nothing) => label(path, from, true);
		expect(gone(lineHref(line.id))).toEqual({
			where: 'Chat',
			what: 'Line not found',
			ink: 'var(--room-chat)',
			gone: true
		});
		expect(gone(threadHref(thread.id))).toMatchObject({ what: 'Thread not found', gone: true });
		expect(gone(replyHref(thread.id, reply.id))).toMatchObject({
			what: 'Reply not found',
			gone: true
		});
		expect(gone(replyHref(thread.id, reply.id), { ...known, replies: [] })).toMatchObject({
			what: 'Reply not found in “Where next”',
			gone: true
		});
		expect(gone(pollHref(poll.id))).toMatchObject({ what: 'Poll not found', gone: true });
		expect(gone(answerHref('nonsense', answer.id))).toMatchObject({
			what: 'Answer not found',
			gone: true
		});
		expect(gone(answerHref('rabbit-hole', answer.id))).toMatchObject({
			what: 'Answer to “What is the last rabbit hole you fell down?” not found',
			gone: true
		});
		// An answer to another question is not this one.
		expect(gone(answerHref('place', answer.id), known).gone).toBe(true);
		expect(gone(answerReplyHref('rabbit-hole', answerReply.id))).toMatchObject({
			what: 'Reply under an answer to “What is the last rabbit hole you fell down?” not found',
			gone: true
		});
		expect(gone(answerReplyHref('place', answerReply.id), known).gone).toBe(true);
		expect(gone(answerReplyHref('rabbit-hole', answerReply.id), known).gone).toBe(false);
		// What is there is not gone, and an account or a post is never known to be.
		expect(gone(threadHref(thread.id), known).gone).toBe(false);
		expect(gone('/directory/did:plc:ada').gone).toBe(false);
		expect(gone('/feed?post=at://x').gone).toBe(false);
	});

	it('knows a game that is not one of the site’s at once', () => {
		expect(label('/arcade/constructor')).toMatchObject({ what: 'Game not found', gone: true });
	});

	it('tells a line let go for its age from one deleted', () => {
		const start = Date.UTC(2026, 11, 1);
		// Made first: tid() never goes back in time, so a key made after the chat's would be later.
		const before = `did:plc:bo/${tid(start - 3_600_000)}`;
		const within = `did:plc:bo/${tid(start + 30_000)}`;
		const full: Message[] = Array.from({ length: CHAT_LINES }, (_, i) => {
			const at = start + i * 60_000;
			return {
				id: `did:plc:ada/${tid(at)}`,
				by: ada,
				text: `Line ${i}`,
				at,
				channel: 'chat' as const
			};
		});
		const chat = { ...nothing, messages: full };
		expect(label(lineHref(before), chat, true).what).toBe('Line too old to show');
		expect(label(lineHref(within), chat, true).what).toBe('Line not found');
		// With room left in the chat, nothing has been let go: an older line was deleted.
		const some = { ...nothing, messages: full.slice(-10) };
		expect(label(lineHref(before), some, true).what).toBe('Line not found');
		expect(label(lineHref(full[0].id), chat, true)).toMatchObject({
			what: 'Ada: Line 0',
			gone: false
		});
		// Each channel keeps its own lines: a full chat room's channel says nothing of the Polls'.
		const polls = (id: string) => label(lineHref(id, 'polls'), chat, true).what;
		expect(polls(before)).toBe('Line not found');
	});
});
