import { describe, expect, it } from 'vitest';
import { seeing } from './device.ts';
import {
	add,
	AWAY,
	DECLINES,
	decline,
	due,
	finish,
	FRESH,
	look,
	readKept,
	REST,
	SETTLE,
	STAY,
	VISITS,
	type Kept
} from './timing.ts';

/*
 * Suggesting the site be put on a phone's home screen (src/lib/install). The
 * manifest and icons that make it installable are tested in src/lib/pwa.
 */

const IPHONE_SAFARI =
	'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const IPHONE_CHROME =
	'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1';
const IPHONE_FIREFOX =
	'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/132.0 Mobile/15E148 Safari/605.1.15';
const IPHONE_INSTAGRAM =
	'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83 Instagram 356.0.0.21.107 (iPhone15,3; iOS 18_1; en_US; en; scale=3.00; 1290x2796; 653462164)';
const MAC_SAFARI =
	'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';
const ANDROID_CHROME =
	'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const ANDROID_SAMSUNG =
	'Mozilla/5.0 (Linux; Android 14; SAMSUNG SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36';
const ANDROID_FIREFOX = 'Mozilla/5.0 (Android 14; Mobile; rv:132.0) Gecko/132.0 Firefox/132.0';
const ANDROID_EDGE =
	'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 EdgA/131.0.0.0';
const ANDROID_WEB_VIEW =
	'Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.81 Mobile Safari/537.36';
const WINDOWS_CHROME =
	'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

describe('which phone or tablet it is', () => {
	it('knows an iPhone, and its browser', () => {
		expect(seeing(IPHONE_SAFARI, 5)).toEqual({ device: 'ios', browser: 'safari', inApp: false });
		expect(seeing(IPHONE_CHROME, 5)).toEqual({ device: 'ios', browser: 'chrome', inApp: false });
		expect(seeing(IPHONE_FIREFOX, 5)).toEqual({ device: 'ios', browser: 'other', inApp: false });
	});

	it('tells an iPad, which says it is a Mac, from a Mac by its touch screen', () => {
		expect(seeing(MAC_SAFARI, 5)).toEqual({ device: 'ios', browser: 'safari', inApp: false });
		expect(seeing(MAC_SAFARI, 0).device).toBeNull();
	});

	it('knows an Android phone, and its browser', () => {
		expect(seeing(ANDROID_CHROME, 5)).toEqual({
			device: 'android',
			browser: 'chrome',
			inApp: false
		});
		expect(seeing(ANDROID_SAMSUNG, 5).browser).toBe('samsung');
		expect(seeing(ANDROID_FIREFOX, 5)).toEqual({
			device: 'android',
			browser: 'other',
			inApp: false
		});
		// Edge names Chrome as well, and its menus are its own.
		expect(seeing(ANDROID_EDGE, 5).browser).toBe('other');
	});

	it('knows a browser inside another app, where it cannot be done', () => {
		expect(seeing(IPHONE_INSTAGRAM, 5)).toMatchObject({ device: 'ios', inApp: true });
		expect(seeing(ANDROID_WEB_VIEW, 5)).toMatchObject({ device: 'android', inApp: true });
	});

	it('is nothing it knows on a computer', () => {
		expect(seeing(WINDOWS_CHROME, 0)).toEqual({ device: null, browser: 'chrome', inApp: false });
	});
});

describe('when it is suggested', () => {
	const DAY = 24 * 60 * 60_000;
	const start = Date.parse('2026-12-01T12:00:00Z');

	/** Visits a few hours apart, each one counted as it begins. */
	function visits(n: number): Kept {
		let kept = FRESH;
		for (let i = 0; i < n; i++) kept = look(kept, start + i * 3 * 60 * 60_000).kept;
		return kept;
	}

	it('counts a visit after half an hour away, and not before', () => {
		const first = look(FRESH, start);
		expect(first).toMatchObject({ arrived: true, kept: { visits: 1, seen: start } });

		const still = look(first.kept, start + AWAY - 1);
		expect(still).toMatchObject({ arrived: false, kept: { visits: 1 } });

		const back = look(still.kept, start + 2 * AWAY);
		expect(back).toMatchObject({ arrived: true, kept: { visits: 2 } });
	});

	it('is not suggested on a first look round', () => {
		const kept = visits(1);
		expect(due(kept, start, SETTLE)).toBe(false);
		expect(due(kept, start, STAY - 1)).toBe(false);
	});

	it('is suggested once someone has stayed a while, on any visit', () => {
		expect(due(visits(1), start, STAY)).toBe(true);
	});

	it(`is suggested from the visit numbered ${VISITS}, once it has settled`, () => {
		expect(due(visits(VISITS - 1), start, SETTLE)).toBe(false);
		expect(due(visits(VISITS), start, SETTLE - 1)).toBe(false);
		expect(due(visits(VISITS), start, SETTLE)).toBe(true);
	});

	it('rests for a fortnight once put away, and then comes back', () => {
		const put = decline(visits(VISITS), start);
		expect(due(put, start + DAY, STAY)).toBe(false);
		expect(due(put, start + REST - 1, STAY)).toBe(false);
		expect(due(put, start + REST, STAY)).toBe(true);
	});

	it(`is not suggested again once put away ${DECLINES} times`, () => {
		let kept = visits(VISITS);
		for (let i = 0; i < DECLINES; i++) kept = decline(kept, start + i * REST);
		expect(due(kept, start + 10 * REST, STAY)).toBe(false);
	});

	it('is not suggested again once the steps are read or it is installed', () => {
		expect(due(finish(visits(VISITS)), start, STAY)).toBe(false);
		expect(due(add(visits(VISITS)), start, STAY)).toBe(false);
	});

	it('knows it is on the home screen once it has been put there, and not from the steps being read', () => {
		expect(finish(visits(1)).added).toBe(false);
		expect(add(visits(1)).added).toBe(true);
		// What was kept before this was asked of it says nothing of it.
		expect(readKept({ visits: 4, seen: start, done: true })).toMatchObject({
			done: true,
			added: false
		});
	});

	it('reads back what was kept, and takes anything it does not understand as never having happened', () => {
		const kept: Kept = {
			visits: 4,
			seen: start,
			declined: 1,
			rest: start + REST,
			done: false,
			added: true
		};
		expect(readKept(JSON.parse(JSON.stringify(kept)))).toEqual(kept);
		expect(readKept(null)).toEqual(FRESH);
		expect(readKept('nonsense')).toEqual(FRESH);
		expect(
			readKept({ visits: -3, seen: 'yesterday', declined: 1.5, done: 'yes', added: 1 })
		).toEqual({
			...FRESH,
			declined: 1
		});
	});
});
