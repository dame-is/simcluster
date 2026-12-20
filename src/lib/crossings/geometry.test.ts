import { describe, expect, it } from 'vitest';
import type { Team } from './board.ts';
import { built, centres, middle, span } from './geometry.ts';

describe('centres', () => {
	it('is the mean place of each team, leaving out accounts with none', () => {
		const teams: (Team | null)[] = ['A', 'A', 'B', null];
		const out = centres([0, 10, 50, 999], [0, 20, 50, 999], (i) => teams[i]);
		expect(out).toEqual({ A: { x: 5, y: 10 }, B: { x: 50, y: 50 } });
	});
});

describe('span and built', () => {
	const s = span({ x: 0, y: 0 }, { x: 100, y: 0 }, 0.25);

	it('keeps the bridge off both centres', () => {
		expect(s).toEqual({ x1: 25, y1: 0, x2: 75, y2: 0 });
		expect(middle(s)).toEqual({ x: 50, y: 0 });
	});

	it('lays planks from both ends toward the middle', () => {
		expect(built(s, 0)).toEqual([]);
		expect(built(s, 0.5)).toEqual([
			{ x1: 25, y1: 0, x2: 37.5, y2: 0 },
			{ x1: 75, y1: 0, x2: 62.5, y2: 0 }
		]);
		const whole = built(s, 2);
		expect(whole[0].x2).toBe(50);
		expect(whole[1].x2).toBe(50);
	});
});
