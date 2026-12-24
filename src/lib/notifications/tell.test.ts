import { describe, expect, it } from 'vitest';
import {
	relayMessage,
	announcementMessage,
	eventMessage
} from '../../../consumer/lib/push/messages.ts';
import { waitingNote } from '#lib/moderation/waiting.ts';
import type { Note } from './notes.ts';
import {
	keyOf,
	marksOf,
	noticeOf,
	noticesFor,
	telling,
	toldFrom,
	TOLD_KEPT,
	toTell,
	waiting,
	type Since
} from './tell.ts';

const NOW = Date.parse('2026-12-23T12:00:00Z');
const MIN = 60_000;
const ADA = 'did:plc:ada';

const note = (over: Partial<Note> = {}): Note => ({
	id: 'group mention m1 1',
	source: 'group',
	kind: 'mention',
	at: NOW,
	who: [{ id: ADA, name: 'Ada' }],
	count: 1,
	verb: 'mentioned you in the chat',
	quote: 'are you around?',
	href: '/chat#line-m1',
	room: 'chat',
	personal: true,
	...over
});

const since = (over: Partial<Since> = {}): Since => ({
	since: NOW - 10 * MIN,
	seen: 0,
	blueskySeen: 0,
	told: {},
	pushed: new Map(),
	...over
});

describe('what an open tab tells of', () => {
	it('is what the bell counts and has as new, oldest first', () => {
		const later = note({ id: 'group mention m2 1', at: NOW + MIN });
		const poll = note({ id: 'group poll p1 1', kind: 'poll', personal: false });
		const elsewhere = note({ id: 'bluesky like at://x/y/z', source: 'bluesky', cluster: false });
		expect(toTell([later, poll, elsewhere, note()], since())).toEqual([note(), later]);
		expect(toTell([note()], since({ seen: NOW }))).toEqual([]);
	});

	it('leaves out what was there before the tab was put away, and the time away', () => {
		expect(toTell([note({ at: NOW - 20 * MIN })], since())).toEqual([]);
		expect(toTell([note({ source: 'away', kind: 'away' })], since())).toEqual([]);
		// A writer whose clock runs a minute behind.
		expect(toTell([note({ at: NOW - 11 * MIN })], since())).toHaveLength(1);
	});

	it('says each thing once', () => {
		const told = telling({}, [note()]);
		expect(toTell([note()], since({ told }))).toEqual([]);
	});

	it('tells of each reply the bell gathers into one, and only the first of a day’s reactions', () => {
		const reply = note({ id: 'group reply-to-you m1 1', kind: 'reply-to-you' });
		const reaction = note({ id: 'group reaction m1 🎉 1', kind: 'reaction' });
		const told = telling({}, [reply, reaction]);
		const next = [
			{ ...reply, at: NOW + MIN },
			{ ...reaction, at: NOW + MIN }
		];
		expect(toTell(next, since({ told }))).toEqual([next[0]]);
	});

	it('leaves out what a push to this device has said, by the tag or the address it had', () => {
		const chat = relayMessage(
			{ ref: 'r', to: ADA, why: 'mention', room: 'chat', path: '/chat#line-m1' },
			null
		)!;
		const words = announcementMessage({
			uri: `at://${ADA}/net.simcluster.announcement/3k`,
			rkey: '3k',
			text: 'Hello',
			link: null,
			at: NOW
		});
		const event = eventMessage({
			id: 1,
			at: new Date(NOW).toISOString(),
			actor: ADA,
			handle: 'ada.example.com',
			kind: 'reply',
			collection: 'app.bsky.feed.post',
			rkey: '3p',
			subject: 'did:plc:me',
			quoted: null,
			mentions: [],
			told: 'did:plc:me'
		})!;
		const announcement = note({
			id: `announcement at://${ADA}/net.simcluster.announcement/3k`,
			source: 'announcement',
			kind: 'announcement',
			href: undefined
		});
		const reply = note({
			id: `bluesky reply at://${ADA}/app.bsky.feed.post/3p`,
			source: 'bluesky',
			kind: 'reply',
			cluster: true,
			href: `/feed?post=${ADA}/3p`
		});
		const pushed = new Map(
			[chat, words, event].flatMap(({ url, tag }) =>
				marksOf({ path: url!, tag }).map((mark) => [mark, NOW + 5_000] as const)
			)
		);
		const other = note({ id: 'group mention m9 1', href: '/chat#line-m9' });
		expect(toTell([note(), announcement, reply, other], since({ pushed }))).toEqual([other]);
		// A comment on the same poll after the push is another one.
		const comment = note({ id: 'c', kind: 'comment', href: '/polls?poll=p', at: NOW + MIN });
		expect(toTell([comment], since({ pushed: new Map([['/polls?poll=p', NOW]]) }))).toEqual([
			comment
		]);
	});

	it('says a report once, whether the push or the bell has it first, and each new one', () => {
		const at = (ms: number) => waitingNote([{ subject: 'did:plc:mal', reports: 1, at: ms }])!;
		const push = relayMessage(
			{ ref: `${ADA}/3l`, to: 'did:plc:me', why: 'report', room: 'chat', path: '/backroom' },
			null,
			NOW + MIN
		)!;
		expect(noticeOf(at(NOW))).toMatchObject({ url: push.url, tag: push.tag });
		const pushed = new Map(
			marksOf({ path: push.url!, tag: push.tag }).map((mark) => [mark, NOW + MIN])
		);
		expect(toTell([at(NOW)], since({ pushed }))).toEqual([]);
		expect(toTell([at(NOW + 2 * MIN)], since({ pushed }))).toHaveLength(1);
		const told = telling({}, [at(NOW)]);
		expect(toTell([at(NOW)], since({ told }))).toEqual([]);
		expect(toTell([at(NOW + MIN)], since({ told }))).toHaveLength(1);
		expect(toTell([at(NOW)], since({ covered: ['reports'] }))).toEqual([]);
		expect(toTell([at(NOW)], since({ covered: ['rooms'] }))).toHaveLength(1);
	});

	it('leaves to Apple’s pushes what they cover, since no tab hears of those', () => {
		const vote = note({ id: 'v', kind: 'votes', room: 'polls', href: '/polls?poll=p' });
		const comment = note({ id: 'c', kind: 'comment', room: 'polls', href: '/polls?poll=p' });
		expect(toTell([note(), vote, comment], since({ covered: ['rooms'] }))).toEqual([vote]);
		expect(toTell([note()], since({ covered: ['announcements'] }))).toEqual([note()]);
		expect(toTell([note(), comment], since({ covered: ['mentions', 'room:polls'] }))).toEqual([
			comment
		]);
	});

	it('remembers what the bell had as the person looked away', () => {
		const old = note({ at: NOW - 60 * MIN });
		expect(waiting([old, note({ personal: false })], 0, 0)).toEqual([old]);
		expect(waiting([old], NOW, 0)).toEqual([]);
	});
});

describe('what is remembered', () => {
	it('keeps the latest, and reads back only times', () => {
		const many = Array.from({ length: TOLD_KEPT + 5 }, (_, i) =>
			note({ id: `n${i}`, kind: 'votes', at: i })
		);
		const told = telling({}, many);
		expect(Object.keys(told)).toHaveLength(TOLD_KEPT);
		expect(told.n4).toBeUndefined();
		expect(told[keyOf(many.at(-1)!)]).toBe(TOLD_KEPT + 4);
		expect(toldFrom({ a: 1, b: 'x', c: null })).toEqual({ a: 1 });
		expect(toldFrom([1])).toEqual({});
		expect(toldFrom(null)).toEqual({});
	});
});

describe('what each says', () => {
	it('has who did what, their words, and where it is', () => {
		expect(noticeOf(note())).toEqual({
			title: 'Ada mentioned you in the chat',
			body: 'are you around?',
			url: '/chat#line-m1',
			tag: 'rooms:chat',
			at: NOW
		});
		expect(
			noticeOf(note({ verb: 'voted in your poll', subject: 'Tea?', quote: undefined }))
		).toEqual(expect.objectContaining({ title: 'Ada voted in your poll “Tea?”', body: undefined }));
	});

	it('opens only the site', () => {
		const away = noticeOf(note({ href: 'https://example.com/' }));
		expect(away.url).toBe('/notifications');
		expect(noticeOf(note({ href: undefined })).url).toBe('/notifications');
	});

	it('is one line for a crowd', () => {
		const notes = [1, 2, 3, 4].map((i) => note({ id: `n${i}`, at: NOW + i }));
		expect(noticesFor(notes.slice(0, 3))).toHaveLength(3);
		expect(noticesFor(notes)).toEqual([
			expect.objectContaining({
				title: '4 new notifications',
				body: 'Ada mentioned you in the chat',
				url: '/notifications'
			})
		]);
	});
});
