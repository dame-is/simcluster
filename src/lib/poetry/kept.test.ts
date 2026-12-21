import { describe, expect, it } from 'vitest';
import { readKept } from './kept.ts';

const kit = [
	{
		id: 'd0-moss',
		word: 'moss',
		fragment: false,
		sources: ['at://did:plc:ada/app.bsky.feed.post/1']
	},
	{ id: 'd1-ing', word: 'ing', fragment: true, sources: [] }
];

describe('readKept', () => {
	it('reads back a draft as it was kept', () => {
		const draft = { kit, placed: { 'd0-moss': { x: 100, y: 200, rot: -2 } }, name: 'Moss' };
		expect(readKept(JSON.stringify(draft))).toEqual(draft);
	});

	it('drops places for tiles the kit does not have, and places that are not numbers', () => {
		const got = readKept(
			JSON.stringify({
				kit,
				placed: {
					'd0-moss': { x: 1, y: 2, rot: 0 },
					gone: { x: 1, y: 2, rot: 0 },
					'd1-ing': { x: 'a' }
				}
			})
		);
		expect(got?.placed).toEqual({ 'd0-moss': { x: 1, y: 2, rot: 0 } });
		expect(got?.name).toBe('');
	});

	it('reads nothing from what this site did not write', () => {
		expect(readKept(null)).toBeNull();
		expect(readKept('not json')).toBeNull();
		expect(readKept(JSON.stringify({ kit: [{ id: 1 }], placed: {} }))).toBeNull();
		expect(readKept(JSON.stringify({ kit, placed: null }))).toBeNull();
	});
});
