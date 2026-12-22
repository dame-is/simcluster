import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** How the browser keeps that someone has disconnected their Bluesky notifications (./disconnected.svelte.ts). */

const KEY = 'simcluster:bluesky-notes-disconnected:did:plc:me';
const kept = new Map<string, string>();
let listeners: ((event: { key: string }) => void)[] = [];

beforeEach(() => {
	vi.resetModules();
	kept.clear();
	listeners = [];
	vi.stubGlobal('localStorage', {
		getItem: (key: string) => kept.get(key) ?? null,
		setItem: (key: string, value: string) => void kept.set(key, value),
		removeItem: (key: string) => void kept.delete(key)
	});
	vi.stubGlobal('window', {
		addEventListener: (_: string, tell: (event: { key: string }) => void) => listeners.push(tell)
	});
});
afterEach(() => void vi.unstubAllGlobals());

const load = async () => (await import('./disconnected.svelte.ts')).disconnected;

describe('disconnecting Bluesky notifications', () => {
	it('is each account’s own, and nobody’s signed out', async () => {
		const disconnected = await load();
		disconnected.set(true);
		expect(disconnected.yes).toBe(false);
		expect(kept.size).toBe(0);
		disconnected.use('did:plc:me');
		disconnected.set(true);
		disconnected.use('did:plc:other');
		expect(disconnected.yes).toBe(false);
		disconnected.use(null);
		expect(disconnected.yes).toBe(false);
		disconnected.use('did:plc:me');
		expect(disconnected.yes).toBe(true);
	});

	it('is still so on the next visit, until they connect them again', async () => {
		kept.set(KEY, 'yes');
		const disconnected = await load();
		disconnected.use('did:plc:me');
		expect(disconnected.yes).toBe(true);
		disconnected.set(false);
		expect(disconnected.yes).toBe(false);
		expect(kept.has(KEY)).toBe(false);
	});

	it('is shared by the browser’s tabs', async () => {
		const disconnected = await load();
		disconnected.use('did:plc:me');
		kept.set(KEY, 'yes');
		for (const tell of listeners) tell({ key: KEY });
		expect(disconnected.yes).toBe(true);
		kept.delete(KEY);
		for (const tell of listeners) tell({ key: KEY });
		expect(disconnected.yes).toBe(false);
	});

	it('holds for the visit where the browser keeps nothing', async () => {
		vi.stubGlobal('localStorage', {
			getItem: () => null,
			setItem: () => {
				throw new Error('Full');
			}
		});
		const disconnected = await load();
		disconnected.use('did:plc:me');
		disconnected.set(true);
		expect(disconnected.yes).toBe(true);
	});
});
