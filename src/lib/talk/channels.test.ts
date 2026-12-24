import { describe, expect, it } from 'vitest';
import type { Message } from '#lib/data/types.ts';
import { CLOSED_ROOMS, ROOMS } from '#lib/rooms.ts';
import {
	CHANNELS,
	channelForPath,
	channelHref,
	channelInSearch,
	channelName,
	channelOf,
	roomOf,
	linesIn,
	MAIN,
	newAtFoot,
	unseenIn,
	type Mark
} from './channels.ts';

const line = (id: string, by: string, at: number, channel: Message['channel']): Message => ({
	id,
	by: { id: by, name: by },
	text: id,
	at,
	channel
});

describe('channels', () => {
	it('has one for every room, the chat room’s own first', () => {
		expect(CHANNELS).toEqual(ROOMS.map((room) => room.id));
		expect(CHANNELS[0]).toBe(MAIN);
	});

	it('reads a record’s channel: none is the chat’s own, and one with no room is no channel', () => {
		expect(channelOf(undefined)).toBe('chat');
		expect(channelOf('')).toBe('chat');
		expect(channelOf('polls')).toBe('polls');
		expect(channelOf('garden')).toBeNull();
		expect(channelOf(7)).toBeNull();
	});

	it('finds the channel of the room a page is in, and a room inside a room talks in its room’s', () => {
		expect(channelForPath('/polls')).toBe('polls');
		expect(channelForPath('/arcade/circle')).toBe('arcade');
		expect(channelForPath('/landmarks/museum')).toBe('landmarks');
		expect(channelForPath('/')).toBeNull();
		expect(channelForPath('/settings')).toBeNull();
	});

	it('gives Create one chat for all of it: the channel the Whiteboard had', () => {
		for (const path of ['/create', '/create/whiteboard', '/create/music', '/whiteboard']) {
			expect(channelForPath(path)).toBe('whiteboard');
		}
		// The lines said there before 24 December 2026 name this channel, so they are Create's now.
		expect(channelOf('whiteboard')).toBe('whiteboard');
		expect(roomOf('whiteboard').name).toBe('Create');
		expect(channelHref('whiteboard')).toBe('/chat?channel=whiteboard');
		expect(channelOf('create')).toBeNull();
	});

	it('has none for a room that has closed', () => {
		for (const { id, path } of CLOSED_ROOMS) {
			expect(CHANNELS).not.toContain(id);
			expect(channelOf(id)).toBeNull();
			expect(channelForPath(path)).toBeNull();
			expect(channelInSearch(new URLSearchParams(`channel=${id}`))).toBe('chat');
		}
	});

	it('reads a channel in full in the chat room', () => {
		expect(channelHref('chat')).toBe('/chat');
		expect(channelHref('arcade')).toBe('/chat?channel=arcade');
		expect(channelInSearch(new URLSearchParams('channel=polls'))).toBe('polls');
		expect(channelInSearch(new URLSearchParams('channel=garden'))).toBe('chat');
		expect(channelInSearch(new URLSearchParams(''))).toBe('chat');
	});

	it('names a channel in a sentence', () => {
		expect(channelName('chat')).toBe('the chat');
		expect(channelName('listening')).toBe('the Listening room chat');
	});

	it('counts the lines in a channel someone else wrote after the last one seen', () => {
		const lines = [
			line('a', 'ada', 10, 'polls'),
			line('b', 'me', 20, 'polls'),
			line('c', 'bo', 30, 'polls'),
			line('d', 'bo', 40, 'arcade')
		];
		expect(linesIn(lines, 'polls').map((l) => l.id)).toEqual(['a', 'b', 'c']);
		expect(unseenIn(lines, 'polls', 'me', 10)).toBe(1);
		expect(unseenIn(lines, 'polls', 'me', 0)).toBe(2);
		expect(unseenIn(lines, 'arcade', 'me', 0)).toBe(1);
		expect(unseenIn(lines, 'chat', 'me', 0)).toBe(0);
		// A stub where someone hidden wrote isn't counted.
		expect(
			unseenIn([...lines, { ...line('e', 'cy', 50, 'arcade'), veil: 'mute' }], 'arcade', 'me', 0)
		).toBe(1);
	});

	it('counts as new only the lines that come after the one that was at the foot', () => {
		const mark = (id: string, at: number): Mark => ({ key: id, at, id });
		const before = [mark('a', 10), mark('c', 30)];
		const foot = before.at(-1)!;
		// Nothing before: the first lines read are not new.
		expect(newAtFoot(before, null)).toBe(0);
		expect(newAtFoot(before, foot)).toBe(0);
		expect(newAtFoot([...before, mark('d', 40), mark('e', 50)], foot)).toBe(2);
		// Older lines read late go in above the foot, and are not new.
		expect(newAtFoot([mark('a', 10), mark('b', 20), mark('c', 30)], foot)).toBe(0);
		expect(
			newAtFoot([mark('0', 5), mark('a', 10), mark('b', 20), mark('c', 30), mark('d', 40)], foot)
		).toBe(1);
		// A line whose time moves (one dated ahead is held to now) is still the same line.
		expect(newAtFoot([mark('a', 10), { ...foot, at: 99 }], foot)).toBe(0);
	});

	it('goes by where the foot line stood when it has gone from the log', () => {
		const foot: Mark = { key: 'c', at: 30, id: 'did:plc:c/3' };
		const lines: Mark[] = [
			{ key: 'a', at: 10, id: 'did:plc:a/1' },
			{ key: 'b', at: 30, id: 'did:plc:b/2' },
			{ key: 'd', at: 30, id: 'did:plc:d/4' },
			{ key: 'e', at: 40, id: 'did:plc:e/5' }
		];
		// b is from the same millisecond but sorts before it; d sorts after it.
		expect(newAtFoot(lines, foot)).toBe(2);
		expect(newAtFoot(lines.slice(0, 2), foot)).toBe(0);
	});
});
