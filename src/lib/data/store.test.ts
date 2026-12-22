import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OAuthSession } from '@atproto/oauth-client-browser';

/**
 * How the rooms open once their code has arrived: that code is swapped for
 * rooms that only say whose they are, and it can be told to fail to load.
 */

const fake = vi.hoisted(() => ({ failures: 0, made: [] as { session: unknown }[] }));

vi.mock('#lib/atproto/account.svelte.ts', () => ({ account: { name: 'Me' } }));

const session = () => ({ did: 'did:plc:me' }) as unknown as OAuthSession;

async function load() {
	vi.doMock('#lib/atproto/rooms.svelte.ts', () => {
		if (fake.failures-- > 0) throw new TypeError('Failed to fetch');
		return {
			SharedRooms: class {
				status = 'opening';
				ready = false;
				session: unknown;
				constructor(session: unknown) {
					this.session = session;
					fake.made.push(this);
				}
				close() {}
			}
		};
	});
	return (await import('./store.svelte.ts')).store;
}

beforeEach(() => {
	vi.resetModules();
	vi.useFakeTimers();
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	fake.failures = 0;
	fake.made = [];
});

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

describe('opening the rooms', () => {
	it('tries their code again when it fails to load, and says it is loading until then', async () => {
		const store = await load();
		fake.failures = 3;
		void store.connect(session(), true);
		await vi.advanceTimersByTimeAsync(1_000);
		expect(store.shared).toBeNull();
		expect(store.loading).toBe(true);
		await vi.advanceTimersByTimeAsync(60_000);
		expect(store.shared).toBe(fake.made[0]);
		expect(fake.made).toHaveLength(1);
	});

	it('opens them once, on the new session, for someone who signed out and back in meanwhile', async () => {
		const store = await load();
		fake.failures = 3;
		void store.connect(session(), true);
		await vi.advanceTimersByTimeAsync(1_000);
		void store.connect(null, false);
		expect(store.loading).toBe(false);
		const back = session();
		void store.connect(back, true);
		await vi.advanceTimersByTimeAsync(120_000);
		expect(fake.made).toHaveLength(1);
		expect(fake.made[0].session).toBe(back);
	});
});
