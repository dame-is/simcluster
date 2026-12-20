import { describe, expect, it } from 'vitest';
import { day, shortDay } from './format.ts';
import { hangUnder } from './pop.ts';

describe('hangUnder', () => {
	it('hangs the box 6px under the button, from its left edge', () => {
		expect(hangUnder({ left: 120.4, bottom: 40.2 }, 1440)).toEqual({ x: 120, y: 46, w: 320 });
	});

	it('keeps the box 8px inside the right edge', () => {
		expect(hangUnder({ left: 1300, bottom: 40 }, 1440)).toEqual({ x: 1112, y: 46, w: 320 });
	});

	it('keeps the box 8px inside the left edge, and narrows it to a narrow window', () => {
		expect(hangUnder({ left: 2, bottom: 80 }, 300)).toEqual({ x: 8, y: 86, w: 284 });
	});

	it('takes another width', () => {
		expect(hangUnder({ left: 0, bottom: 0 }, 1440, 240).w).toBe(240);
	});
});

describe('the day in words', () => {
	it('names a UTC day short and long, whatever the time zone', () => {
		expect(shortDay('2026-12-19')).toBe('Sat, Dec 19');
		expect(day('2026-12-19')).toBe('December 19, 2026');
	});
});
