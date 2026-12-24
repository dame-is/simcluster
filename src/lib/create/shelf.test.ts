import { describe, expect, it } from 'vitest';
import { EMPTY, keeping, MOST_TAPES, shelfFrom, stored, without } from './shelf.ts';
import { blank } from './tape.ts';

const NOW = Date.UTC(2026, 11, 24);
const tape = (id: string, changed: number) => ({ ...blank(id, NOW - 1000), changed });

describe('the shelf', () => {
	it('is empty when nothing was kept, or what was kept cannot be read', () => {
		expect(shelfFrom(null, NOW)).toEqual(EMPTY);
		expect(shelfFrom('{nonsense', NOW)).toEqual(EMPTY);
		expect(shelfFrom('7', NOW)).toEqual(EMPTY);
		expect(shelfFrom('{"tapes":"none"}', NOW)).toEqual(EMPTY);
	});

	it('comes back as it was kept', () => {
		const shelf = {
			open: 'b',
			tapes: [tape('b', NOW - 10), tape('a', NOW - 20)],
			click: true,
			snap: 0.5 as const
		};
		expect(shelfFrom(stored(shelf), NOW)).toEqual(shelf);
	});

	it('drops what is not a tape and a second tape with the same id', () => {
		const text = JSON.stringify({
			tapes: [tape('a', NOW - 5), 4, { id: 'b' }, tape('a', NOW - 9)]
		});
		const shelf = shelfFrom(text, NOW);
		expect(shelf.tapes.map((t) => t.id)).toEqual(['a']);
		expect(shelf.tapes[0].changed).toBe(NOW - 5);
	});

	it('forgets which tape was open if that tape is not on it', () => {
		const text = JSON.stringify({
			open: 'gone',
			tapes: [tape('a', NOW - 5)],
			snap: 3,
			click: 'yes'
		});
		expect(shelfFrom(text, NOW)).toMatchObject({ open: null, snap: 1, click: false });
	});

	it('puts a tape first when it is kept, in place of the one it was', () => {
		const shelf = { ...EMPTY, tapes: [tape('a', NOW - 20), tape('b', NOW - 30)] };
		const next = keeping(shelf, { ...tape('b', NOW), name: 'Changed' });
		expect(next.tapes.map((t) => t.id)).toEqual(['b', 'a']);
		expect(next.tapes[0].name).toBe('Changed');
	});

	it('lets the tape changed longest ago go when it is full', () => {
		const tapes = Array.from({ length: MOST_TAPES }, (_, i) => tape(`t${i}`, NOW - 100 - i));
		const next = keeping({ ...EMPTY, tapes }, tape('new', NOW));
		expect(next.tapes.length).toBe(MOST_TAPES);
		expect(next.tapes[0].id).toBe('new');
		expect(next.tapes.some((t) => t.id === `t${MOST_TAPES - 1}`)).toBe(false);
	});

	it('takes a tape off, and forgets it was open', () => {
		const shelf = { ...EMPTY, open: 'a', tapes: [tape('a', NOW - 20), tape('b', NOW - 30)] };
		expect(without(shelf, 'a')).toMatchObject({ open: null, tapes: [{ id: 'b' }] });
		expect(without(shelf, 'b').open).toBe('a');
	});
});
