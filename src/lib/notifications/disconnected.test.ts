import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * How the browser keeps that someone has disconnected their Bluesky
 * notifications, and what passes between it and their account
 * (./disconnected.svelte.ts). src/lib/settings/settings.test.ts has the
 * account's side.
 */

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
		expect(kept.get(KEY)).toBe('no');
	});

	it('is shared by the browser’s tabs', async () => {
		const disconnected = await load();
		disconnected.use('did:plc:me');
		kept.set(KEY, 'yes');
		for (const tell of listeners) tell({ key: KEY });
		expect(disconnected.yes).toBe(true);
		kept.set(KEY, 'no');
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
		expect(disconnected.unkept).toBe(true);
		disconnected.use('did:plc:other');
		expect(disconnected.yes).toBe(false);
		expect(disconnected.unkept).toBe(false);
		disconnected.use('did:plc:me');
		expect(disconnected.yes).toBe(true);
	});

	it('goes on while they are at their server to allow them again, and if they turn back there', async () => {
		let disconnected = await load();
		disconnected.use('did:plc:me');
		disconnected.set(true);
		disconnected.ask();
		vi.resetModules();
		disconnected = await load();
		disconnected.use('did:plc:me');
		expect(disconnected.yes).toBe(true);
	});

	it('ends when they come back with the permission, and not for one who never went', async () => {
		const disconnected = await load();
		disconnected.use('did:plc:me');
		disconnected.set(true);
		disconnected.allowed();
		expect(disconnected.yes).toBe(true);
		disconnected.ask();
		disconnected.allowed();
		expect(disconnected.yes).toBe(false);
		expect(kept.get(KEY)).toBe('no');
	});
});

describe('hearing it from the account', () => {
	it('is waited for by a browser that has never heard, and by no other', async () => {
		const disconnected = await load();
		disconnected.use('did:plc:me');
		expect(disconnected.known).toBe(false);
		// The account answered, and had nothing to say.
		disconnected.settle(true);
		expect([disconnected.known, disconnected.yes]).toEqual([true, false]);
		disconnected.use('did:plc:other');
		expect(disconnected.known).toBe(false);
		disconnected.use('did:plc:me');
		expect(disconnected.known).toBe(true);
	});

	it('is not waited for once the account can’t be asked, and is asked for again on the next visit', async () => {
		const disconnected = await load();
		disconnected.use('did:plc:me');
		disconnected.settle(false);
		expect([disconnected.known, disconnected.yes]).toEqual([true, false]);
		expect(kept.size).toBe(0);
	});

	it('wins over what this browser had, either way, and is not sent back', async () => {
		const disconnected = await load();
		const sent: string[] = [];
		disconnected.keepWith((choice) => sent.push(choice));
		disconnected.use('did:plc:me');
		disconnected.take('hide');
		expect(disconnected.yes).toBe(true);
		expect(kept.get(KEY)).toBe('yes');
		disconnected.take('show');
		expect(disconnected.yes).toBe(false);
		expect(kept.get(KEY)).toBe('no');
		expect(sent).toEqual([]);
	});

	it('leaves someone gone to allow them again as they were', async () => {
		const disconnected = await load();
		disconnected.use('did:plc:me');
		disconnected.set(true);
		disconnected.ask();
		disconnected.take('hide');
		disconnected.allowed();
		expect(disconnected.yes).toBe(false);
	});
});

describe('telling the account', () => {
	it('is done as each choice is made, and not for one who has only gone to allow them', async () => {
		const disconnected = await load();
		const sent: string[] = [];
		disconnected.keepWith((choice) => sent.push(choice));
		disconnected.use('did:plc:me');
		disconnected.settle(true);
		disconnected.set(true);
		disconnected.ask();
		expect(sent).toEqual(['hide']);
		disconnected.allowed();
		expect(sent).toEqual(['hide', 'show']);
		expect(disconnected.unsent('hide')).toBe(null);
	});

	it('keeps a choice made before the account was read for when it is, once', async () => {
		kept.set(KEY, 'asked');
		const disconnected = await load();
		disconnected.use('did:plc:me');
		disconnected.allowed();
		expect(disconnected.unsent('hide')).toBe('show');
		expect(disconnected.unsent('hide')).toBe(null);
	});

	it('adds that they are disconnected here to an account that has made no choice', async () => {
		kept.set(KEY, 'yes');
		const disconnected = await load();
		disconnected.use('did:plc:me');
		expect(disconnected.unsent('show')).toBe(null);
		expect(disconnected.unsent(undefined)).toBe('hide');
		disconnected.set(false);
		disconnected.use('did:plc:other');
		expect(disconnected.unsent(undefined)).toBe(null);
	});
});
