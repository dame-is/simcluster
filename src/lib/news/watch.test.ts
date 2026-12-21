import { describe, expect, it } from 'vitest';
import {
	WATCH_ALL,
	heard,
	modeIn,
	NEW_IN,
	pullsOn,
	pullsTo,
	readRoomNews,
	roomNewsOf,
	notWatched,
	sameNews,
	withMode,
	withPulls
} from './watch.ts';
import { NEWSY } from './news.ts';

describe('which rooms are watched', () => {
	it('watches every room, with the pulls on, until something is chosen', () => {
		for (const news of [null, undefined, WATCH_ALL]) {
			expect(modeIn(news, 'chat')).toBe('watch');
			expect(pullsOn(news)).toBe(true);
			expect(pullsTo(news, 'arcade')).toBe(true);
		}
	});

	it('says what is new in every room that can have something new', () => {
		for (const room of NEWSY) expect(NEW_IN[room]).toBeTruthy();
	});

	it('points the way only to a watched room, and to none with the pulls off', () => {
		let news = withMode(null, 'arcade', 'count');
		news = withMode(news, 'icebreakers', 'mute');
		expect(pullsTo(news, 'chat')).toBe(true);
		expect(pullsTo(news, 'arcade')).toBe(false);
		expect(pullsTo(news, 'icebreakers')).toBe(false);
		news = withPulls(news, false);
		expect(pullsTo(news, 'chat')).toBe(false);
		// Turning the pulls off leaves each room's choice as it was.
		expect(modeIn(news, 'arcade')).toBe('count');
		expect(modeIn(news, 'icebreakers')).toBe('mute');
	});

	it('writes down only what differs from the default, one entry a room, in order of name', () => {
		let news = withMode(null, 'whiteboard', 'mute');
		news = withMode(news, 'arcade', 'count');
		news = withMode(news, 'whiteboard', 'count');
		expect(news).toEqual({
			rooms: [
				{ room: 'arcade', mode: 'count' },
				{ room: 'whiteboard', mode: 'count' }
			]
		});
		// Watching a room again takes it out.
		expect(withMode(news, 'arcade', 'watch')).toEqual({
			rooms: [{ room: 'whiteboard', mode: 'count' }]
		});
		// Pulls on is the default, so it is not written.
		expect(withPulls(withPulls(news, false), true)).toEqual(news);
		expect(withPulls(news, false)).toEqual({ pulls: false, rooms: news.rooms });
	});

	it('leaves muted rooms out of what is new, and nothing else', () => {
		const counts = { chat: 3, forum: 2, arcade: 9 };
		const news = withMode(withMode(null, 'arcade', 'mute'), 'forum', 'count');
		expect(heard(counts, news)).toEqual({ chat: 3, forum: 2 });
		expect(heard(counts, null)).toEqual(counts);
		expect(heard(counts, withPulls(null, false))).toEqual(counts);
	});

	it('names the rooms that only count and the rooms muted, among those it knows', () => {
		const news = {
			rooms: [
				{ room: 'arcade', mode: 'mute' as const },
				{ room: 'cellar', mode: 'mute' as const },
				{ room: 'icebreakers', mode: 'count' as const },
				{ room: 'polls', mode: 'mute' as const }
			]
		};
		const ids = ({ count, mute }: ReturnType<typeof notWatched>) => ({
			count: count.map((room) => room.id),
			mute: mute.map((room) => room.id)
		});
		// In the order the site lists the rooms.
		expect(ids(notWatched(news))).toEqual({ count: ['icebreakers'], mute: ['arcade', 'polls'] });
		expect(ids(notWatched(null))).toEqual({ count: [], mute: [] });
	});

	it('tells two sets of choices apart, and nothing chosen from watching every room', () => {
		expect(sameNews(null, WATCH_ALL)).toBe(true);
		expect(
			sameNews(withMode(null, 'icebreakers', 'mute'), withMode(null, 'icebreakers', 'mute'))
		).toBe(true);
		expect(
			sameNews(withMode(null, 'icebreakers', 'mute'), withMode(null, 'icebreakers', 'count'))
		).toBe(false);
		expect(sameNews(withPulls(null, false), null)).toBe(false);
	});
});

describe('the choices as a record holds them', () => {
	it('reads what it knows', () => {
		expect(
			roomNewsOf({
				pulls: false,
				rooms: [
					{ room: 'icebreakers', mode: 'mute' },
					{ room: 'arcade', mode: 'count' }
				]
			})
		).toEqual({
			pulls: false,
			rooms: [
				{ room: 'arcade', mode: 'count' },
				{ room: 'icebreakers', mode: 'mute' }
			]
		});
		// Chosen, and every room watched: still a choice, so the account's wins over a browser's.
		expect(roomNewsOf({ rooms: [] })).toEqual({ rooms: [] });
		expect(roomNewsOf({})).toEqual({ rooms: [] });
	});

	it('keeps a room this copy does not know, so writing from here does not take it away', () => {
		expect(roomNewsOf({ rooms: [{ room: 'cellar', mode: 'mute' }] })).toEqual({
			rooms: [{ room: 'cellar', mode: 'mute' }]
		});
		expect(modeIn({ rooms: [{ room: 'cellar', mode: 'mute' }] }, 'chat')).toBe('watch');
	});

	it('reads what it does not know as not chosen', () => {
		expect(
			roomNewsOf({
				pulls: 'no',
				rooms: [
					{ room: 'chat', mode: 'whisper' },
					{ room: 'Not A Room!', mode: 'mute' },
					{ room: 'forum' },
					'icebreakers',
					null,
					{ room: 'polls', mode: 'watch' }
				]
			})
		).toEqual({ rooms: [] });
		expect(roomNewsOf(null)).toBeUndefined();
		expect(roomNewsOf('mute')).toBeUndefined();
		expect(roomNewsOf([{ room: 'chat', mode: 'mute' }])).toBeUndefined();
	});

	it('takes the first where a room is named twice', () => {
		expect(
			roomNewsOf({
				rooms: [
					{ room: 'chat', mode: 'mute' },
					{ room: 'chat', mode: 'count' }
				]
			})
		).toEqual({ rooms: [{ room: 'chat', mode: 'mute' }] });
	});

	it('reads what a browser keeps, and nothing from what it cannot', () => {
		expect(
			readRoomNews(JSON.stringify({ rooms: [{ room: 'icebreakers', mode: 'mute' }] }))
		).toEqual({
			rooms: [{ room: 'icebreakers', mode: 'mute' }]
		});
		expect(readRoomNews(null)).toBeNull();
		expect(readRoomNews('{not json')).toBeNull();
		expect(readRoomNews('"mute"')).toBeNull();
	});
});
