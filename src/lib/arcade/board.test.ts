import { describe, expect, it } from 'vitest';
import type { Score } from '#lib/data/types.ts';
import { bestFor, GAMES, leaderboard } from './board.ts';

const score = (id: string, game: Score['game'], who: string, value: number, at = 0): Score => ({
	id,
	game,
	value,
	at,
	by: { id: who, name: who }
});

describe('leaderboard', () => {
	const scores = [
		score('1', 'circle', 'a', 80),
		score('2', 'circle', 'a', 92),
		score('3', 'circle', 'b', 95),
		score('4', 'reaction', 'a', 300),
		score('5', 'reaction', 'a', 240),
		score('6', 'reaction', 'b', 260)
	];

	it('keeps each player once, at their best, higher first for the circle', () => {
		expect(leaderboard(scores, 'circle').map((s) => s.id)).toEqual(['3', '2']);
	});

	it('ranks lower first for reaction time', () => {
		expect(leaderboard(scores, 'reaction').map((s) => s.id)).toEqual(['5', '6']);
	});

	it('breaks a tie by who got there first', () => {
		const tie = [score('x', 'circle', 'a', 90, 20), score('y', 'circle', 'b', 90, 10)];
		expect(leaderboard(tie, 'circle').map((s) => s.id)).toEqual(['y', 'x']);
	});

	it('stops at the limit', () => {
		expect(leaderboard(scores, 'circle', 1)).toHaveLength(1);
	});
});

describe('bestFor', () => {
	it("finds one player's best, or nothing", () => {
		const scores = [score('1', 'reaction', 'a', 300), score('2', 'reaction', 'a', 250)];
		expect(bestFor(scores, 'reaction', 'a')?.id).toBe('2');
		expect(bestFor(scores, 'reaction', 'b')).toBeNull();
		expect(bestFor(scores, 'reaction', undefined)).toBeNull();
	});
});

describe('GAMES', () => {
	it('shows each score in its own unit', () => {
		expect(GAMES.circle.show(91.234)).toBe('91.2%');
		expect(GAMES.reaction.show(243.6)).toBe('244 ms');
	});
});
