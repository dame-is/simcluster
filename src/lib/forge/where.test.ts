import { describe, expect, it } from 'vitest';
import { cleanPath, hrefOf, lineOf, tabOf, titleOf, whereOf, type Where } from './where.ts';

const at = (search: string) => whereOf(new URLSearchParams(search));

describe('whereOf', () => {
	it('opens on the front with nothing asked', () => {
		expect(at('')).toEqual({ view: 'front' });
		expect(at('?tree=')).toEqual({ view: 'front' });
	});

	it('reads a folder and a file', () => {
		expect(at('?tree=src/lib')).toEqual({ view: 'tree', path: 'src/lib' });
		expect(at('?blob=src/lib/rooms.ts')).toEqual({ view: 'blob', path: 'src/lib/rooms.ts' });
	});

	it('keeps a path inside the repository', () => {
		expect(at('?blob=../../etc/passwd')).toEqual({ view: 'blob', path: 'etc/passwd' });
		expect(at('?tree=/src//lib/./')).toEqual({ view: 'tree', path: 'src/lib' });
		expect(cleanPath('..')).toBe('');
	});

	it('reads every change, the issues and one issue', () => {
		expect(at('?commits')).toEqual({ view: 'commits' });
		expect(at('?issues')).toEqual({ view: 'issues', state: 'open' });
		expect(at('?issues&state=closed')).toEqual({ view: 'issues', state: 'closed' });
		expect(at('?issue=3mabc2xyz')).toEqual({ view: 'issue', key: '3mabc2xyz' });
	});

	it('leaves out an issue key that is not one', () => {
		expect(at('?issue=<script>')).toEqual({ view: 'front' });
	});

	it('reads the form for a new issue, a problem unless it says an idea', () => {
		expect(at('?new')).toEqual({ view: 'new', kind: 'problem', about: null, from: null });
		expect(at('?new=idea&from=/chat')).toEqual({
			view: 'new',
			kind: 'idea',
			about: null,
			from: '/chat'
		});
		expect(at('?new=problem&about=src/lib/rooms.ts')).toMatchObject({ about: 'src/lib/rooms.ts' });
	});

	it('takes only a page on this site as where it came from', () => {
		expect(at('?new&from=https://example.com')).toMatchObject({ from: null });
		expect(at('?new&from=//example.com')).toMatchObject({ from: null });
		expect(at('?new&from=javascript:alert(1)')).toMatchObject({ from: null });
	});
});

describe('lineOf', () => {
	it('reads the line a fragment names, and nothing else', () => {
		expect(lineOf('#L1')).toBe(1);
		expect(lineOf('#L120')).toBe(120);
		for (const other of ['', '#', '#L', '#L0', '#L01', '#l12', '#L12x', '#line-12', 'L12']) {
			expect(lineOf(other), other).toBeNull();
		}
	});
});

describe('hrefOf', () => {
	const places: Where[] = [
		{ view: 'front' },
		{ view: 'tree', path: 'src/lib' },
		{ view: 'blob', path: 'src/routes/+page.svelte' },
		{ view: 'commits' },
		{ view: 'issues', state: 'open' },
		{ view: 'issues', state: 'closed' },
		{ view: 'issue', key: '3mabc2xyz' },
		{ view: 'new', kind: 'idea', about: 'README.md', from: '/chat' }
	];

	it('goes back to the same place', () => {
		for (const place of places) {
			const href = hrefOf(place);
			expect(href.startsWith('/tangled')).toBe(true);
			expect(whereOf(new URL(href, 'https://x.test').searchParams), href).toEqual(place);
		}
	});

	it('reads as the path does', () => {
		expect(hrefOf({ view: 'tree', path: 'src/lib' })).toBe('/tangled?tree=src/lib');
		expect(hrefOf({ view: 'blob', path: 'a b/c.ts' })).toBe('/tangled?blob=a%20b/c.ts');
	});
});

describe('tabOf', () => {
	it('puts the front, a folder and a file under the code, and every change under the changes', () => {
		expect(tabOf(at(''))).toBe('code');
		expect(tabOf(at('?tree=src/lib'))).toBe('code');
		expect(tabOf(at('?blob=README.md'))).toBe('code');
		expect(tabOf(at('?commits'))).toBe('changes');
	});

	it('puts the issues and the form under neither', () => {
		for (const search of ['?issues', '?issues&state=closed', '?issue=3mabc2xyz', '?new=idea']) {
			expect(tabOf(at(search)), search).toBeNull();
		}
	});
});

describe('titleOf', () => {
	it('names a file by its name, and the form by what it is for', () => {
		expect(titleOf({ view: 'blob', path: 'src/lib/rooms.ts' })).toBe('rooms.ts');
		expect(titleOf({ view: 'new', kind: 'idea', about: null, from: null })).toBe(
			'Suggest something'
		);
	});
});
