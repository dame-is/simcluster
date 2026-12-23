import { describe, expect, it } from 'vitest';
import { LINE_PICTURES } from '#lib/data/types.ts';
import {
	lineGist,
	NARROWEST,
	printShape,
	printWidth,
	roomFor,
	ROOMY,
	SNUG,
	WIDEST
} from './pictures.ts';

describe('lineGist', () => {
	it('is the line’s words when it has any, pictures or not', () => {
		expect(lineGist({ text: 'look at this' })).toBe('look at this');
		expect(lineGist({ text: 'look at this', pictures: [{}, {}] })).toBe('look at this');
	});

	it('counts the pictures of a line with no words', () => {
		expect(lineGist({ text: '', pictures: [{}] })).toBe('A picture');
		expect(lineGist({ text: '  \n', pictures: [{}, {}, {}] })).toBe('3 pictures');
	});

	it('is empty for a line with neither', () => {
		expect(lineGist({ text: '' })).toBe('');
		expect(lineGist({ text: ' ', pictures: [] })).toBe('');
	});
});

describe('printShape', () => {
	it('keeps a picture’s own shape where the log has room for it', () => {
		expect(printShape(1200, 800)).toBe(1.5);
		expect(printShape(800, 1000)).toBe(0.8);
	});

	it('crops a strip to the widest and the narrowest the log draws', () => {
		expect(printShape(4000, 300)).toBe(WIDEST);
		expect(printShape(300, 4000)).toBe(NARROWEST);
	});

	it('takes a shape that isn’t one as square', () => {
		expect(printShape(0, 0)).toBe(1);
		expect(printShape(100, 0)).toBe(1);
		expect(printShape(NaN, 100)).toBe(1);
	});
});

describe('printWidth', () => {
	it('fills the room across for a wide picture, and stays within it down', () => {
		expect(printWidth(2, ROOMY)).toBe(ROOMY.across);
		expect(printWidth(2, ROOMY) / 2).toBeLessThanOrEqual(ROOMY.down);
	});

	it('fills the room down for a tall picture', () => {
		const wide = printWidth(0.5, ROOMY);
		expect(wide).toBe(ROOMY.down * 0.5);
		expect(wide / 0.5).toBe(ROOMY.down);
	});

	it('is smaller in the chat over a room', () => {
		for (const shape of [NARROWEST, 1, 1.5, WIDEST]) {
			expect(printWidth(shape, SNUG)).toBeLessThan(printWidth(shape, ROOMY));
			expect(printWidth(shape, SNUG)).toBeLessThanOrEqual(SNUG.across);
			expect(printWidth(shape, SNUG) / shape).toBeLessThanOrEqual(SNUG.down + 0.5);
		}
	});
});

describe('roomFor', () => {
	it('takes every file while the line has room', () => {
		expect(roomFor(['a', 'b'], 0)).toEqual({ taken: ['a', 'b'], left: null });
		expect(roomFor(['a', 'b'], LINE_PICTURES - 2)).toEqual({ taken: ['a', 'b'], left: null });
	});

	it('takes the first that fit, and says how many', () => {
		const files = ['a', 'b', 'c', 'd', 'e', 'f'];
		const all = roomFor(files, 0);
		expect(all.taken).toEqual(files.slice(0, LINE_PICTURES));
		expect(all.left).toContain(`only the first ${LINE_PICTURES} were taken`);
		const one = roomFor(files, LINE_PICTURES - 1);
		expect(one.taken).toEqual(['a']);
		expect(one.left).toContain('only the first one was taken');
	});

	it('takes none once the line is full', () => {
		const full = roomFor(['a'], LINE_PICTURES);
		expect(full.taken).toEqual([]);
		expect(full.left).toContain('this one has them');
	});
});
