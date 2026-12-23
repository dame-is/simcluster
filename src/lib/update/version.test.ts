import { describe, expect, it } from 'vitest';
import {
	mayComeAlong,
	mayLoadAgain,
	mayTry,
	putBack,
	readLeft,
	toAnotherPage,
	warning,
	type Stake
} from './version.ts';

/* When a new version of the site is brought into an open tab, and what is put back once it is. */

const NOW = Date.parse('2026-12-23T12:00:00Z');
const MIN = 60_000;
const none: Stake = { writing: false, words: false, player: false, page: false };

describe('when it may come', () => {
	it('comes when nothing would be lost', () => {
		expect(mayComeAlong(none)).toBe(true);
		expect(mayLoadAgain(none)).toBe(true);
	});

	it.each(['writing', 'words', 'player'] as const)('never comes by itself over %s', (what) => {
		expect(mayComeAlong({ ...none, [what]: true })).toBe(false);
		expect(mayLoadAgain({ ...none, [what]: true })).toBe(false);
	});

	it('leaves a page in use where it is, but comes along when that page is left', () => {
		expect(mayLoadAgain({ ...none, page: true })).toBe(false);
		expect(mayComeAlong({ ...none, page: true })).toBe(true);
	});

	it('comes with another page, not with another part of the same one', () => {
		const url = (path: string) => new URL(path, 'https://simcluster.net');
		expect(toAnotherPage(url('/'), url('/chat'))).toBe(true);
		expect(toAnotherPage(url('/chat'), url('/chat?channel=forum#line-a'))).toBe(false);
	});
});

describe('trying again', () => {
	it('stops for a while once it has got the version it left', () => {
		const left = { version: 'old', at: NOW };
		expect(mayTry(left, 'old', NOW + MIN)).toBe(false);
		expect(mayTry(left, 'old', NOW + 10 * MIN)).toBe(true);
	});

	it('goes on for a tab that has never tried, or got the new one', () => {
		expect(mayTry(null, 'old', NOW)).toBe(true);
		expect(mayTry({ version: 'old', at: NOW }, 'new', NOW + 1)).toBe(true);
	});
});

describe('what is put back', () => {
	const left = { version: 'old', at: NOW, href: '/feed', y: 900, chat: true };

	it('is how far down the page was and the chat over the room, on the page that was asked for', () => {
		expect(putBack(left, '/feed', NOW + 2000)).toEqual({ y: 900, chat: true });
	});

	it('is nothing on another page, or long afterwards', () => {
		const nothing = { y: 0, chat: false };
		expect(putBack(left, '/map', NOW + 2000)).toEqual(nothing);
		expect(putBack(left, '/feed', NOW + 2 * MIN)).toEqual(nothing);
		expect(putBack(null, '/feed', NOW)).toEqual(nothing);
	});

	it('is read from the tab, and anything unreadable is no note at all', () => {
		expect(readLeft(JSON.stringify(left))).toEqual(left);
		expect(readLeft('{"version":"old","at":1,"y":"far"}')).toEqual({
			version: 'old',
			at: 1,
			href: undefined,
			y: undefined,
			chat: false
		});
		for (const raw of [null, '', '{', '5', '{"version":"old"}']) expect(readLeft(raw)).toBeNull();
	});
});

describe('the warning', () => {
	it('says what pressing the button would lose, words first', () => {
		expect(warning({ words: true, player: true })).toMatch(/haven’t sent/);
		expect(warning({ words: false, player: true })).toMatch(/player/);
		expect(warning({ words: false, player: false })).toBeNull();
	});
});
