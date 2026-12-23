import { expect, it } from 'vitest';
import { stepLine } from './timing.ts';

it('says what was reached and how long after the page began, to the millisecond', () => {
	expect(stepLine('Rooms: shown', 1234.56)).toBe('Rooms: shown, 1235 ms after the page began');
	expect(stepLine('Sign-in: picked up', 0)).toBe('Sign-in: picked up, 0 ms after the page began');
});
