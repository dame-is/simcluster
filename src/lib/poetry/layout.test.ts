import { describe, expect, it } from 'vitest';
import type { PoemTile } from '#lib/data/types.ts';
import {
	BOARD_ASPECT_SCALE,
	BOARD_FONT_SCALE,
	layOut,
	measureBoard,
	onField,
	poemText,
	readingOrder
} from './layout.ts';

const tile = (word: string, x: number, y: number, fragment = false): PoemTile => ({
	word,
	fragment,
	x,
	y,
	rot: 0,
	src: []
});

describe('reading a poem', () => {
	it('reads in rows from the top, each from the left, with near heights as one row', () => {
		const tiles = [tile('stone', 600, 210), tile('moss', 200, 200), tile('keeps', 300, 400)];
		expect(readingOrder(tiles).map((row) => row.map((t) => t.word))).toEqual([
			['moss', 'stone'],
			['keeps']
		]);
	});

	it('joins an ending to the word before it, and starts a line with one alone', () => {
		const tiles = [
			tile('walk', 100, 100),
			tile('ing', 200, 100, true),
			tile('home', 300, 100),
			tile('ed', 100, 300, true),
			tile('late', 200, 300)
		];
		expect(poemText(tiles)).toBe('walking home\ned late');
	});

	it('keeps places whole and on the field', () => {
		expect(onField(-3)).toBe(0);
		expect(onField(1000.6)).toBe(1000);
		expect(onField(412.4)).toBe(412);
	});
});

describe('the board', () => {
	it('keeps the box the tiles took up and their type against it', () => {
		const board = measureBoard(
			[
				{ x: 100, y: 50, w: 100, h: 30 },
				{ x: 300, y: 150, w: 80, h: 30 }
			],
			800,
			600,
			18
		)!;
		expect(board).toEqual({
			aspect: Math.round((280 / 130) * BOARD_ASPECT_SCALE),
			font: Math.round((18 / 280) * BOARD_FONT_SCALE),
			bx: 125,
			by: 83,
			bw: 350,
			bh: 217
		});
		expect(measureBoard([], 800, 600, 18)).toBeNull();
	});

	it('lays a poem out again in its own shape, inside its frame', () => {
		const tiles = [tile('moss', 200, 200), tile('stone', 500, 200)];
		const board = { aspect: 3000, font: 6000, bx: 100, by: 150, bw: 500, bh: 100 };
		const laid = layOut(tiles, board)!;
		expect(laid.aspect).toBe(2.2);
		for (const t of laid.tiles) {
			expect(t.left).toBeGreaterThan(0);
			expect(t.left).toBeLessThan(100);
			expect(t.top).toBeGreaterThan(0);
			expect(t.top).toBeLessThan(100);
		}
		expect(laid.tiles[1].left - laid.tiles[0].left).toBeGreaterThan(0);
		expect(laid.font).toBeGreaterThan(0);
	});

	it('guesses a board for a poem from another app that has none', () => {
		const laid = layOut([tile('moss', 200, 200), tile('stone', 500, 400)], null)!;
		expect(laid.tiles).toHaveLength(2);
		expect(layOut([], null)).toBeNull();
	});
});
