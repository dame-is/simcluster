import { describe, expect, it } from 'vitest';
import { keyboardLift, LEAST } from './keyboard.ts';

/**
 * How much of a window a phone's keyboard covers (./keyboard.ts), from the
 * figures a browser gives. The windows here are a phone's, 852px tall.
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
