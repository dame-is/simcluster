import { afterEach, describe, expect, it, vi } from 'vitest';

/*
 * Putting a look on the page, against a pretend one that changes a moment
 * after it is asked to, as a browser that fades between looks does.
 */

afterEach(() => vi.unstubAllGlobals());

describe('changing the look', () => {
	it('ends on the last choice, however quickly they come', async () => {
		const dataset: Record<string, string> = { theme: 'light', palette: 'riso' };
		const changes: (() => void)[] = [];
		const media = { matches: false, addEventListener: () => {} };
		vi.stubGlobal('window', { matchMedia: () => media });
		vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });
		vi.stubGlobal('document', {
			documentElement: { dataset },
			visibilityState: 'visible',
			startViewTransition(change: () => void) {
				changes.push(change);
				return { ready: Promise.resolve(), finished: Promise.resolve() };
			}
		});
		const { theme } = await import('./theme.svelte.ts');

		theme.set('dark');
		theme.set('light');
		for (const change of changes) change();
		expect(dataset.theme).toBe('light');

		theme.set('dark');
		theme.setPalette('mono');
		for (const change of changes) change();
		expect(dataset).toEqual({ theme: 'dark', palette: 'mono' });
	});
});
