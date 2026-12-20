import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/navigation', () => ({ goto: vi.fn() }));

const { DEFAULT_LAYER, LINKS_LAYER, graphSearch, readGraphQuery } = await import('./open.ts');

const read = (search: string) => readGraphQuery(new URL(`https://simcluster.net/map${search}`));

describe('readGraphQuery', () => {
	it('reads an address with no layer as the live layer', () => {
		expect(DEFAULT_LAYER).toBe('live');
		expect(read('').layer).toBe('live');
		expect(read('?account=someone.example').layer).toBe('live');
		expect(read('?layer=').layer).toBe('live');
	});

	it('reads a named layer as it is', () => {
		expect(read('?layer=links').layer).toBe(LINKS_LAYER);
		expect(read('?layer=live').layer).toBe('live');
		expect(read('?layer=day&day=2026-12-19').layer).toBe('day');
	});

	it('leaves every other key empty where the address has none', () => {
		expect(read('?layer=links')).toEqual({
			view: '',
			layer: 'links',
			split: '',
			account: '',
			with: '',
			day: '',
			kind: '',
			at: ''
		});
	});
});

describe('graphSearch', () => {
	it('writes the links layer, and takes the live layer out', () => {
		expect(graphSearch('', { layer: LINKS_LAYER })).toBe('?layer=links');
		expect(graphSearch('?layer=links&split=1', { layer: 'live' })).toBe('?split=1');
		expect(graphSearch('?layer=live&account=a.example', { kind: 'likes' })).toBe(
			'?layer=live&account=a.example&kind=likes'
		);
	});

	it('takes a key out for an empty value, and gives nothing for an empty query', () => {
		expect(graphSearch('?split=2', { split: '' })).toBe('');
		expect(graphSearch('?day=2026-12-19&layer=day', { layer: 'live', day: '' })).toBe('');
	});

	it('keeps the keys it is not given', () => {
		expect(graphSearch('?account=a.example&split=1', { layer: 'replay' })).toBe(
			'?account=a.example&split=1&layer=replay'
		);
	});
});
