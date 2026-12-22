import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** How far the notifications have been read (./seen.svelte.ts), in a browser with more than one tab open. */

const KEY = 'simcluster:notifications-seen';

const kept = new Map<string, string>();
let listeners: ((event: { key: string }) => void)[] = [];

/** Another tab writes it down, and this one is told. */
function elsewhere(key: string, at: number) {
	kept.set(key, String(at));
	for (const tell of listeners) tell({ key });
}

beforeEach(() => {
	vi.resetModules();
	kept.clear();
	listeners = [];
	vi.stubGlobal('localStorage', {
		getItem: (key: string) => kept.get(key) ?? null,
		setItem: (key: string, value: string) => void kept.set(key, value)
	});
	vi.stubGlobal('window', {
		addEventListener: (_: string, tell: (event: { key: string }) => void) => listeners.push(tell)
	});
});

afterEach(() => void vi.unstubAllGlobals());

describe('reading in another tab', () => {
	it('counts as read here too, and is not undone by reading less far here', async () => {
		const { seen } = await import('./seen.svelte.ts');
		seen.advance(100);
		elsewhere(KEY, 200);
		expect(seen.at).toBe(200);
		expect(seen.advance(150)).toBe(false);
		expect(kept.get(KEY)).toBe('200');
	});

	it('never moves back, and leaves out what another account has read', async () => {
		const { seen } = await import('./seen.svelte.ts');
		seen.use('did:plc:me');
		seen.advance(100);
		elsewhere(`${KEY}:did:plc:me`, 50);
		elsewhere(`${KEY}:did:plc:other`, 200);
		expect(seen.at).toBe(100);
	});
});
