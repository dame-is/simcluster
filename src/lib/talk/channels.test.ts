import { describe, expect, it } from 'vitest';
import type { Message } from '#lib/data/types.ts';
import { ROOMS } from '#lib/rooms.ts';
import {
	CHANNELS,
	channelForPath,
	channelHref,
	channelInSearch,
	channelName,
	channelOf,
	linesIn,
	MAIN,
	unseenIn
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
		expect(channelOf('forum')).toBe('forum');
		expect(channelOf('garden')).toBeNull();
		expect(channelOf(7)).toBeNull();
	});

	it('finds the channel of the room a page is in, and a room inside a room talks in its room’s', () => {
		expect(channelForPath('/forum')).toBe('forum');
		expect(channelForPath('/arcade/circle')).toBe('arcade');
		expect(channelForPath('/landmarks/museum')).toBe('landmarks');
		expect(channelForPath('/')).toBeNull();
		expect(channelForPath('/settings')).toBeNull();
	});

	it('reads a channel in full in the chat room', () => {
		expect(channelHref('chat')).toBe('/chat');
		expect(channelHref('forum')).toBe('/chat?channel=forum');
		expect(channelInSearch(new URLSearchParams('channel=lab'))).toBe('lab');
		expect(channelInSearch(new URLSearchParams('channel=garden'))).toBe('chat');
		expect(channelInSearch(new URLSearchParams(''))).toBe('chat');
	});

	it('names a channel in a sentence', () => {
		expect(channelName('chat')).toBe('the chat');
		expect(channelName('listening')).toBe('the Listening room chat');
	});

	it('counts the lines in a channel someone else wrote after the last one seen', () => {
		const lines = [
			line('a', 'ada', 10, 'forum'),
			line('b', 'me', 20, 'forum'),
			line('c', 'bo', 30, 'forum'),
			line('d', 'bo', 40, 'lab')
		];
		expect(linesIn(lines, 'forum').map((l) => l.id)).toEqual(['a', 'b', 'c']);
		expect(unseenIn(lines, 'forum', 'me', 10)).toBe(1);
		expect(unseenIn(lines, 'forum', 'me', 0)).toBe(2);
		expect(unseenIn(lines, 'lab', 'me', 0)).toBe(1);
		expect(unseenIn(lines, 'chat', 'me', 0)).toBe(0);
		// A stub where someone hidden wrote isn't counted.
		expect(
			unseenIn([...lines, { ...line('e', 'cy', 50, 'lab'), veil: 'mute' }], 'lab', 'me', 0)
		).toBe(1);
	});
});
