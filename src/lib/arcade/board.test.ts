import { describe, expect, it } from 'vitest';
import type { Score } from '#lib/data/types.ts';
import {
	bestFor,
	GAME_IDS,
	GAMES,
	leaderboard,
	showScore,
	standings,
	type OtherBoard
} from './board.ts';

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

	it('counts only scores made since a time, when given one', () => {
		const dated = [
			score('old', 'circle', 'a', 99, 100),
			score('new', 'circle', 'a', 70, 900),
			score('b', 'circle', 'b', 80, 950)
		];
		expect(leaderboard(dated, 'circle').map((s) => s.id)).toEqual(['old', 'b']);
		expect(leaderboard(dated, 'circle', 10, 500).map((s) => s.id)).toEqual(['b', 'new']);
		expect(leaderboard(dated, 'circle', 10, 1000)).toEqual([]);
	});
});

describe('standings', () => {
	const scores = [
		// circle: c, a, b
		score('1', 'circle', 'a', 90),
		score('2', 'circle', 'b', 80),
		score('3', 'circle', 'c', 95),
		// reaction: a, c, b
		score('4', 'reaction', 'a', 200),
		score('5', 'reaction', 'b', 300),
		score('6', 'reaction', 'c', 250),
		// seconds: a, d
		score('7', 'seconds', 'a', 40),
		score('8', 'seconds', 'd', 900)
	];

	it('gives the top three on each board first, second and third, and ranks by them', () => {
		const table = standings(scores);
		expect(table.map((row) => [row.by.id, row.medals, row.played])).toEqual([
			['a', [2, 1, 0], 3],
			['c', [1, 1, 0], 2],
			['d', [0, 1, 0], 1],
			['b', [0, 0, 2], 2]
		]);
	});

	it('keeps players with no medals, after those with them', () => {
		const crowd = ['p', 'q', 'r', 's'].map((who, i) => score(who, 'circle', who, 90 - i));
		expect(standings(crowd).map((row) => [row.by.id, row.medals])).toEqual([
			['p', [1, 0, 0]],
			['q', [0, 1, 0]],
			['r', [0, 0, 1]],
			['s', [0, 0, 0]]
		]);
	});

	it('puts more games played ahead, medals being equal', () => {
		const crowd = [
			...['p', 'q', 'r'].map((who, i) => score(`c${who}`, 'circle', who, 90 - i)),
			...['p', 'q', 'r'].map((who, i) => score(`r${who}`, 'reaction', who, 200 + i)),
			score('s1', 'circle', 's', 10),
			score('s2', 'reaction', 's', 900),
			score('s3', 'numbers', 'z', 1),
			score('s4', 'numbers', 'y', 1),
			score('s5', 'numbers', 'x', 1),
			score('s6', 'numbers', 's', 1)
		];
		const last = standings(crowd).at(-1)!;
		expect(last.by.id).toBe('s');
		expect(last.medals).toEqual([0, 0, 0]);
		expect(last.played).toBe(3);
	});

	it('counts the same stretch of time as the boards', () => {
		const dated = [score('old', 'circle', 'a', 99, 100), score('new', 'circle', 'b', 50, 900)];
		expect(standings(dated, 500).map((row) => row.by.id)).toEqual(['b']);
	});

	it('stops at the limit, and is empty with no scores', () => {
		expect(standings(scores, 0, 2)).toHaveLength(2);
		expect(standings([])).toEqual([]);
	});

	describe('with a game made elsewhere', () => {
		const board = (...times: [who: string, value: number, at?: number][]): OtherBoard => ({
			game: 'cube',
			better: 'lower',
			scores: times.map(([who, value, at = 0]) => ({ value, at, by: { id: who, name: who } }))
		});

		it('counts each of its boards, and the game once', () => {
			const others = [board(['b', 500], ['b', 300], ['a', 400]), board(['b', 900], ['e', 950])];
			const table = standings([score('1', 'circle', 'a', 90)], 0, 10, others);
			expect(table.map((row) => [row.by.id, row.medals, row.played])).toEqual([
				['b', [2, 0, 0], 1],
				['a', [1, 1, 0], 2],
				['e', [0, 1, 0], 1]
			]);
		});

		it('counts the same stretch of time there', () => {
			const others = [board(['a', 100, 100], ['b', 200, 900])];
			expect(standings([], 500, 10, others).map((row) => row.by.id)).toEqual(['b']);
		});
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

describe('a game with modes', () => {
	const played = (id: string, who: string, value: number, mode: Score['mode']): Score => ({
		...score(id, 'typing', who, value),
		mode
	});
	const scores = [
		played('1', 'a', 80, 'words'),
		played('2', 'a', 60, 'sentences'),
		played('3', 'b', 70, 'sentences'),
		played('4', 'b', 12, 'flawless')
	];

	it('has a board for each mode', () => {
		const board = (mode: Score['mode']) =>
			leaderboard(scores, 'typing', 10, 0, mode).map((s) => s.id);
		expect(board('words')).toEqual(['1']);
		expect(board('sentences')).toEqual(['3', '2']);
		expect(board('flawless')).toEqual(['4']);
		expect(board('passage')).toEqual([]);
	});

	it('takes a best from the mode asked for, or else from the one that is ranked', () => {
		expect(bestFor(scores, 'typing', 'a', 'sentences')?.id).toBe('2');
		expect(bestFor(scores, 'typing', 'a', 'passage')).toBeNull();
		expect(bestFor(scores, 'typing', 'a')?.id).toBe('2');
		expect(bestFor([scores[0]], 'typing', 'a')).toBeNull();
	});

	it('is one game in the standings, by Sentences alone', () => {
		const table = standings([...scores, played('5', 'c', 200, 'words')]);
		expect(table.map((row) => [row.by.id, row.medals, row.played])).toEqual([
			['b', [1, 0, 0], 1],
			['a', [0, 1, 0], 1]
		]);
	});

	it('shows a score in its mode’s own words on that mode’s board', () => {
		expect(showScore('typing', 31.4)).toBe('31 wpm');
		expect(showScore('typing', 31.4, 'sentences')).toBe('31 wpm');
		expect(showScore('typing', 31.4, 'flawless')).toBe('31 words');
		expect(showScore('typing', 1, 'flawless')).toBe('1 word');
		expect(showScore('circle', 90)).toBe('90.0%');
	});
});

describe('GAMES', () => {
	it('shows each score in its own unit', () => {
		expect(GAMES.circle.show(91.234)).toBe('91.2%');
		expect(GAMES.reaction.show(243.6)).toBe('244 ms');
		expect(GAMES.seconds.show(37)).toBe('37 ms off');
		expect(GAMES.seconds.show(1234)).toBe('1.23 s off');
		expect(GAMES.numbers.show(1)).toBe('1 digit');
		expect(GAMES.numbers.show(9)).toBe('9 digits');
		expect(GAMES.targets.show(412.4)).toBe('412 ms');
		expect(GAMES.typing.show(87.6)).toBe('88 wpm');
	});

	it('has a page under the Arcade for each game, named for it', () => {
		for (const id of GAME_IDS) expect(GAMES[id].path).toBe(`/arcade/${id}`);
	});
});
