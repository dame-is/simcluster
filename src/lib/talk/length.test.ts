import { describe, expect, it } from 'vitest';
import { lineOverBy, overBy } from './length.ts';

/** How far over its limit what someone is writing is. */

describe('overBy', () => {
	it('is 0 up to the limit, and counts each character past it', () => {
		expect(overBy('', 5)).toBe(0);
		expect(overBy('12345', 5)).toBe(0);
		expect(overBy('1234567', 5)).toBe(2);
	});

	it('leaves out the space that is not sent', () => {
		expect(overBy('  12345 \n\n', 5)).toBe(0);
	});

	it('counts an emoji as one, however it is made up', () => {
		expect(overBy('👩‍👩‍👧‍👦🏳️‍🌈👍🏽', 3)).toBe(0);
		expect(overBy('👩‍👩‍👧‍👦🏳️‍🌈👍🏽', 2)).toBe(1);
	});

	it('is over when the bytes are too many, though the characters are not', () => {
		const tall = `a${'\u0301'.repeat(100)}`;
		expect(overBy(tall.repeat(99), 600)).toBe(0);
		expect(overBy(tall.repeat(110), 600)).toBeGreaterThanOrEqual(10);
	});

	it('holds a line of chat to its own characters and bytes', () => {
		expect(lineOverBy('x'.repeat(2000))).toBe(0);
		expect(lineOverBy('x'.repeat(2003))).toBe(3);
		expect(lineOverBy('👍'.repeat(2000))).toBe(0);
		expect(lineOverBy('👍🏽'.repeat(2000))).toBeGreaterThan(0);
	});
});
