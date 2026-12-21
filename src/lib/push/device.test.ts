import { describe, expect, it } from 'vitest';
import { isApple, keyBytes, madeWith, reach, type Facts } from './device.ts';

const KEY =
	'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM';

const IPHONE =
	'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';
const MAC =
	'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15';
const ANDROID =
	'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

const facts = (over: Partial<Facts>): Facts => ({
	userAgent: ANDROID,
	maxTouchPoints: 5,
	standalone: false,
	hasPush: true,
	key: KEY,
	...over
});

describe('whether a device can be sent notifications', () => {
	it('is yes in a browser that has push', () => {
		expect(reach(facts({}))).toBe('yes');
		expect(reach(facts({ userAgent: MAC, maxTouchPoints: 0 }))).toBe('yes');
	});

	it('asks an iPhone or iPad in Safari to add the site to the Home Screen first', () => {
		expect(reach(facts({ userAgent: IPHONE, hasPush: false }))).toBe('install');
		// An iPad asking for desktop sites says it is a Mac, but has touch.
		expect(reach(facts({ userAgent: MAC, maxTouchPoints: 5, hasPush: false }))).toBe('install');
	});

	it('is yes on an iPhone once opened from the Home Screen, if iOS gives it push', () => {
		expect(reach(facts({ userAgent: IPHONE, standalone: true }))).toBe('yes');
		expect(reach(facts({ userAgent: IPHONE, standalone: true, hasPush: false }))).toBe(
			'unsupported'
		);
	});

	it('says so where the browser has no push, or the build has no key', () => {
		expect(reach(facts({ hasPush: false }))).toBe('unsupported');
		expect(reach(facts({ key: null }))).toBe('unset');
	});

	it('knows an Apple phone or tablet, and not a Mac', () => {
		expect(isApple({ userAgent: IPHONE, maxTouchPoints: 5 })).toBe(true);
		expect(isApple({ userAgent: MAC, maxTouchPoints: 0 })).toBe(false);
		expect(isApple({ userAgent: ANDROID, maxTouchPoints: 5 })).toBe(false);
	});
});

describe('the site’s key', () => {
	it('turns into the 65 bytes PushManager takes', () => {
		const bytes = keyBytes(KEY);
		expect(bytes.length).toBe(65);
		expect(bytes[0]).toBe(0x04);
		expect(Buffer.from(bytes).toString('base64url')).toBe(KEY);
	});

	it('tells a subscription made with it from one made with another', () => {
		const same = keyBytes(KEY).buffer;
		const other = new Uint8Array(65);
		other[0] = 4;
		expect(madeWith(same, KEY)).toBe(true);
		expect(madeWith(other.buffer, KEY)).toBe(false);
		expect(madeWith(null, KEY)).toBe(false);
	});
});
