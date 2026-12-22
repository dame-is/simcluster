import { describe, expect, it } from 'vitest';
import { backToFoot, keyboardLift, LEAST } from './keyboard.ts';

/**
 * How much of a window a phone's keyboard covers, and where a page it left
 * scrolled past its own foot belongs (./keyboard.ts), from the figures a
 * browser gives. The windows here are a phone's, 852px tall.
 */

const WINDOW = 852;

describe('keyboardLift', () => {
	it('is nothing while the whole window is in sight', () => {
		expect(keyboardLift(WINDOW, { height: WINDOW, offsetTop: 0, scale: 1 })).toBeNull();
	});

	it('is nothing where the browser cannot say what is in sight', () => {
		expect(keyboardLift(WINDOW, null)).toBeNull();
		expect(keyboardLift(WINDOW, undefined)).toBeNull();
	});

	it('is what the keys cover when they come up over the foot of the window', () => {
		expect(keyboardLift(WINDOW, { height: 516, offsetTop: 0, scale: 1 })).toEqual({
			keys: 336,
			seen: 516
		});
	});

	it('counts how far the part in sight has been slid down the window, as an iPhone slides it', () => {
		// 516px in sight, starting 140px down: the last 196px of the window are under the keys.
		expect(keyboardLift(WINDOW, { height: 516, offsetTop: 140, scale: 1 })).toEqual({
			keys: 196,
			seen: 516
		});
	});

	it('is nothing once the part in sight has been slid to the foot of the window', () => {
		expect(keyboardLift(WINDOW, { height: 516, offsetTop: 336, scale: 1 })).toBeNull();
	});

	it("leaves a browser's own bar alone", () => {
		expect(keyboardLift(WINDOW, { height: WINDOW - 60, offsetTop: 0, scale: 1 })).toBeNull();
		expect(keyboardLift(WINDOW, { height: WINDOW - LEAST + 1, offsetTop: 0, scale: 1 })).toBeNull();
		expect(keyboardLift(WINDOW, { height: WINDOW - LEAST, offsetTop: 0, scale: 1 })).toEqual({
			keys: LEAST,
			seen: WINDOW - LEAST
		});
	});

	it('is nothing while the page is pinched in, when less is in sight for another reason', () => {
		expect(keyboardLift(WINDOW, { height: 426, offsetTop: 0, scale: 2 })).toBeNull();
	});

	it('gives whole pixels', () => {
		expect(keyboardLift(WINDOW, { height: 515.6, offsetTop: 0.2, scale: 1 })).toEqual({
			keys: 336,
			seen: 516
		});
	});

	it('is nothing for figures that are not numbers', () => {
		expect(keyboardLift(WINDOW, { height: NaN, offsetTop: 0, scale: 1 })).toBeNull();
	});
});

describe('backToFoot', () => {
	// A page made to fill its window, a pixel taller for the hidden line at its foot, as the chat is.
	const PAGE = WINDOW + 1;
	const whole = { height: WINDOW, offsetTop: 0, scale: 1 };

	it('is nothing while the part in sight ends within the page', () => {
		expect(backToFoot(whole, { top: 0, scrolled: 0, page: PAGE })).toBeNull();
		expect(backToFoot(whole, { top: 1, scrolled: 1, page: PAGE })).toBeNull();
		expect(backToFoot(whole, { top: 400, scrolled: 400, page: 3000 })).toBeNull();
	});

	it('brings a page left past its foot back to its foot', () => {
		// The keys have gone and the page is still 260px up, with nothing under its foot.
		expect(backToFoot(whole, { top: 260, scrolled: 260, page: PAGE })).toBe(1);
		expect(backToFoot(whole, { top: 2408, scrolled: 2408, page: 3000 })).toBe(3000 - WINDOW);
	});

	it('is nothing while the keys are up, when the part in sight is short and ends within the page', () => {
		const up = { height: 516, offsetTop: 0, scale: 1 };
		expect(backToFoot(up, { top: 260, scrolled: 260, page: PAGE })).toBeNull();
		// Slid as far as it goes: the foot of the page stands on the keys.
		expect(backToFoot(up, { top: 337, scrolled: 337, page: PAGE })).toBeNull();
	});

	it('sends a page that says it is in place where it says, when only the part in sight was slid', () => {
		const slid = { height: WINDOW, offsetTop: 259, scale: 1 };
		expect(backToFoot(slid, { top: 260, scrolled: 1, page: PAGE })).toBe(1);
		// A long page at its foot, which is where it stays.
		expect(backToFoot(slid, { top: 2407, scrolled: 2148, page: 3000 })).toBe(2148);
	});

	it('leaves a fraction of a pixel alone', () => {
		const seen = { height: WINDOW + 0.6, offsetTop: 0, scale: 1 };
		expect(backToFoot(seen, { top: 1, scrolled: 1, page: PAGE })).toBeNull();
	});

	it('never sends a page above its head', () => {
		const seen = { height: WINDOW + 0.6, offsetTop: 0, scale: 1 };
		expect(backToFoot(seen, { top: 200, scrolled: 200, page: PAGE })).toBe(0);
	});

	it('is nothing for a page shorter than what is in sight, which has nowhere else to stand', () => {
		expect(backToFoot(whole, { top: 0, scrolled: 0, page: 600 })).toBeNull();
	});

	it('is nothing while the page is pinched in, or where the browser cannot say what is in sight', () => {
		const pinched = { height: 426, offsetTop: 0, scale: 2 };
		expect(backToFoot(pinched, { top: 600, scrolled: 600, page: PAGE })).toBeNull();
		expect(backToFoot(null, { top: 260, scrolled: 260, page: PAGE })).toBeNull();
		expect(backToFoot(undefined, { top: 260, scrolled: 260, page: PAGE })).toBeNull();
	});

	it('is nothing for figures that are not numbers', () => {
		expect(backToFoot(whole, { top: NaN, scrolled: 0, page: PAGE })).toBeNull();
		expect(backToFoot(whole, { top: 260, scrolled: NaN, page: PAGE })).toBeNull();
	});
});
