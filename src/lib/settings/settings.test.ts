import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OAuthSession } from '@atproto/oauth-client-browser';
import type { Prefs } from './prefs.ts';

/**
 * The settings against a pretend account: the space behind them is swapped
 * for one that keeps the record in memory and can be told to refuse.
 */

const fake = vi.hoisted(() => {
	const state = {
		record: null as Record<string, unknown> | null,
		writes: [] as Prefs[],
		reads: 0,
		refuse: null as null | { error: string; status: number }
	};
	class SettingsSpace {
		async read() {
			state.reads++;
			if (state.refuse) throw Object.assign(new Error('no'), state.refuse);
			return state.record;
		}
		async write(patch: Prefs) {
			if (state.refuse) throw Object.assign(new Error('no'), state.refuse);
			state.writes.push(patch);
			state.record = { ...(state.record ?? {}), ...patch };
			return state.record;
		}
	}
	return { state, SettingsSpace };
});

vi.mock('#lib/atproto/settings-space.ts', () => ({ SettingsSpace: fake.SettingsSpace }));

const session = (did = 'did:plc:me') => ({ did, fetchHandler: vi.fn() }) as unknown as OAuthSession;

/** Fresh copies of the settings and of what they put choices on. */
async function load() {
	const { settings } = await import('./settings.svelte.ts');
	const { theme } = await import('#lib/theme.svelte.ts');
	const { client } = await import('#lib/clients/client.svelte.ts');
	return { settings, theme, client };
}

beforeEach(() => {
	vi.resetModules();
	vi.useFakeTimers();
	const kept = new Map<string, string>();
	vi.stubGlobal('localStorage', {
		getItem: (k: string) => kept.get(k) ?? null,
		setItem: (k: string, v: string) => void kept.set(k, v),
		removeItem: (k: string) => void kept.delete(k)
	});
	vi.stubGlobal('window', {
		matchMedia: () => ({ matches: false, addEventListener: vi.fn() }),
		addEventListener: vi.fn()
	});
	vi.stubGlobal('document', {
		documentElement: { dataset: {} },
		visibilityState: 'visible',
		addEventListener: vi.fn(),
		removeEventListener: vi.fn()
	});
	fake.state.record = null;
	fake.state.writes = [];
	fake.state.reads = 0;
	fake.state.refuse = null;
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe('settings', () => {
	it('stays in this browser while signed out', async () => {
		const { settings, theme } = await load();
		settings.set({ theme: 'dark' });
		await vi.advanceTimersByTimeAsync(1000);
		expect(theme.choice).toBe('dark');
		expect(settings.sync).toBe('local');
		expect(fake.state.writes).toEqual([]);
	});

	it('takes up what the account holds on signing in', async () => {
		fake.state.record = { theme: 'dark', palette: 'mono', presence: 'hidden' };
		const { settings, theme } = await load();
		await settings.connect(session());
		expect(theme.choice).toBe('dark');
		expect(theme.palette).toBe('mono');
		expect(settings.presence).toBe('hidden');
		expect(settings.known).toBe(true);
		expect(settings.sync).toBe('synced');
	});

	it('adds choices made in this browser that the account has not made', async () => {
		fake.state.record = { theme: 'dark' };
		const { settings, theme } = await load();
		theme.set('light');
		theme.setPalette('grayscale');
		await settings.connect(session());
		// The account's theme wins; the palette it never chose is added to it.
		expect(theme.choice).toBe('dark');
		await vi.advanceTimersByTimeAsync(1000);
		expect(fake.state.writes).toEqual([{ palette: 'grayscale' }]);
	});

	it('saves a run of changes as one write', async () => {
		const { settings } = await load();
		await settings.connect(session());
		settings.set({ palette: 'mono' });
		settings.set({ palette: 'analogous' });
		settings.set({ theme: 'dark' });
		await vi.advanceTimersByTimeAsync(1000);
		expect(fake.state.writes).toEqual([{ palette: 'analogous', theme: 'dark' }]);
		expect(settings.sync).toBe('synced');
	});

	it('does not know whether to show someone until their account is read', async () => {
		let release = () => {};
		const held = new Promise<void>((resolve) => (release = resolve));
		const read = fake.SettingsSpace.prototype.read;
		vi.spyOn(fake.SettingsSpace.prototype, 'read').mockImplementationOnce(async function (
			this: InstanceType<typeof fake.SettingsSpace>
		) {
			await held;
			return read.call(this);
		});
		fake.state.record = { presence: 'hidden' };
		const { settings } = await load();
		const connecting = settings.connect(session());
		await vi.advanceTimersByTimeAsync(0);
		expect(settings.known).toBe(false);
		release();
		await connecting;
		expect(settings.known).toBe(true);
		expect(await settings.mayShow()).toBe(false);
	});

	it('reads the account again before saying where someone is, once a read is old', async () => {
		const { settings } = await load();
		await settings.connect(session());
		expect(await settings.mayShow()).toBe(true);
		// Hidden from another device.
		fake.state.record = { presence: 'hidden' };
		await vi.advanceTimersByTimeAsync(10_000);
		expect(await settings.mayShow()).toBe(true);
		await vi.advanceTimersByTimeAsync(25_000);
		expect(await settings.mayShow()).toBe(false);
	});

	it('keeps choices here when the sign-in may not use the space', async () => {
		fake.state.refuse = { error: 'ScopeMissingError', status: 403 };
		const { settings, theme } = await load();
		await settings.connect(session());
		expect(settings.sync).toBe('denied');
		expect(settings.known).toBe(true);
		settings.set({ theme: 'dark', presence: 'hidden' });
		await vi.advanceTimersByTimeAsync(1000);
		expect(theme.choice).toBe('dark');
		expect(await settings.mayShow()).toBe(false);
		expect(fake.state.writes).toEqual([]);
	});

	it('remembers whether an account hides, so a reload knows at once', async () => {
		fake.state.record = { presence: 'hidden' };
		const first = await load();
		await first.settings.connect(session());
		vi.resetModules();
		fake.state.refuse = { error: 'Busy', status: 500 };
		const again = await load();
		void again.settings.connect(session());
		await vi.advanceTimersByTimeAsync(0);
		expect(again.settings.known).toBe(true);
		expect(again.settings.presence).toBe('hidden');
		expect(again.settings.sync).toBe('error');
	});

	describe('hiding for a while', () => {
		const HOUR = 60 * 60_000;

		it('hides for the time chosen, then shows again with nothing pressed', async () => {
			const { settings } = await load();
			await settings.connect(session());
			settings.hide(HOUR);
			expect(settings.hidden).toBe(true);
			expect(await settings.mayShow()).toBe(false);
			await vi.advanceTimersByTimeAsync(1000);
			expect(fake.state.writes).toEqual([
				{ presence: 'hidden', presenceUntil: new Date(Date.now() - 1000 + HOUR).toISOString() }
			]);
			await vi.advanceTimersByTimeAsync(HOUR);
			expect(settings.hidden).toBe(false);
			expect(await settings.mayShow()).toBe(true);
		});

		it('hides until shown again, and shows again when asked', async () => {
			const { settings } = await load();
			await settings.connect(session());
			settings.hide(null);
			await vi.advanceTimersByTimeAsync(8 * 24 * HOUR);
			expect(settings.hidden).toBe(true);
			expect(await settings.mayShow()).toBe(false);
			settings.reveal();
			expect(await settings.mayShow()).toBe(true);
			await vi.advanceTimersByTimeAsync(1000);
			expect(fake.state.writes).toEqual([
				{ presence: 'hidden', presenceUntil: null },
				{ presence: 'shown', presenceUntil: null }
			]);
		});

		it('takes up a time set on another device, and its taking away', async () => {
			const until = new Date(Date.now() + HOUR).toISOString();
			fake.state.record = { presence: 'hidden', presenceUntil: until };
			const { settings } = await load();
			await settings.connect(session());
			expect(settings.presenceUntil).toBe(Date.parse(until));
			expect(settings.hidden).toBe(true);
			// Hidden for good, from the other device.
			fake.state.record = { presence: 'hidden' };
			await settings.refresh();
			expect(settings.presenceUntil).toBe(null);
			expect(settings.hidden).toBe(true);
		});

		it('remembers the time, so a reload knows at once', async () => {
			const { settings } = await load();
			await settings.connect(session());
			settings.hide(HOUR);
			await vi.advanceTimersByTimeAsync(1000);
			vi.resetModules();
			fake.state.refuse = { error: 'Busy', status: 500 };
			const again = await load();
			void again.settings.connect(session());
			await vi.advanceTimersByTimeAsync(0);
			expect(again.settings.known).toBe(true);
			expect(again.settings.hidden).toBe(true);
			expect(again.settings.presenceUntil).toBe(settings.presenceUntil);
		});
	});

	describe('a status', () => {
		const HOUR = 60 * 60_000;

		it('is set, saved to the account, and stands until its time is up', async () => {
			const { settings } = await load();
			await settings.connect(session());
			const until = Date.now() + HOUR;
			settings.setStatus({ emoji: '🎧', text: 'Records', until });
			expect(settings.liveStatus).toEqual({ emoji: '🎧', text: 'Records', until });
			await vi.advanceTimersByTimeAsync(1000);
			expect(fake.state.writes).toEqual([
				{ status: { emoji: '🎧', text: 'Records', until: new Date(until).toISOString() } }
			]);
			await vi.advanceTimersByTimeAsync(HOUR);
			expect(settings.liveStatus).toBeNull();
			// Nothing is written for its running out: the record keeps the time gone by.
			expect(fake.state.writes).toHaveLength(1);
		});

		it('is cleared, in the account too', async () => {
			fake.state.record = { status: { emoji: '🌴', text: 'Away' } };
			const { settings } = await load();
			await settings.connect(session());
			expect(settings.liveStatus).toEqual({ emoji: '🌴', text: 'Away', until: null });
			settings.setStatus(null);
			expect(settings.liveStatus).toBeNull();
			await vi.advanceTimersByTimeAsync(1000);
			expect(fake.state.writes).toEqual([{ status: null }]);
		});

		it('takes up one set on another device, and its clearing', async () => {
			const { settings } = await load();
			await settings.connect(session());
			expect(settings.status).toBeNull();
			fake.state.record = { status: { emoji: '🍵', text: 'Tea' } };
			await settings.refresh();
			expect(settings.liveStatus?.text).toBe('Tea');
			fake.state.record = { theme: 'dark' };
			await settings.refresh();
			expect(settings.status).toBeNull();
		});

		it('is not kept in the browser, nor carried from it into the account', async () => {
			const first = await load();
			await first.settings.connect(session());
			first.settings.setStatus({ emoji: '🍵', text: 'Tea', until: null });
			await vi.advanceTimersByTimeAsync(1000);
			// Cleared on another device; this browser does not bring it back.
			fake.state.record = {};
			fake.state.writes = [];
			vi.resetModules();
			const again = await load();
			await again.settings.connect(session());
			await vi.advanceTimersByTimeAsync(1000);
			expect(again.settings.status).toBeNull();
			expect(fake.state.writes).toEqual([]);
		});

		it('goes with signing out', async () => {
			fake.state.record = { status: { emoji: '🌴' } };
			const { settings } = await load();
			await settings.connect(session());
			expect(settings.status).not.toBeNull();
			await settings.connect(null);
			expect(settings.status).toBeNull();
		});
	});

	describe('the app Bluesky links open in', () => {
		it('carries an app picked in this browser into the account', async () => {
			const { settings, client } = await load();
			client.choose('mu');
			await settings.connect(session());
			await vi.advanceTimersByTimeAsync(1000);
			expect(fake.state.writes).toEqual([{ blueskyClient: 'mu' }]);
			expect(client.picked).toBe('mu');
		});

		it('takes the pick away here when another device took it away', async () => {
			fake.state.record = { blueskyClient: 'mu' };
			const { settings, client } = await load();
			await settings.connect(session());
			expect(client.picked).toBe('mu');
			fake.state.record = { theme: 'dark' };
			await settings.refresh();
			expect(client.picked).toBe(null);
		});

		it('saves taking the pick back, and asking each time', async () => {
			fake.state.record = { blueskyClient: 'mu' };
			const { settings, client } = await load();
			await settings.connect(session());
			settings.set({ blueskyClient: null });
			expect(client.picked).toBe(null);
			await vi.advanceTimersByTimeAsync(1000);
			settings.set({ blueskyClient: 'ask' });
			await vi.advanceTimersByTimeAsync(1000);
			expect(fake.state.writes).toEqual([{ blueskyClient: null }, { blueskyClient: 'ask' }]);
			expect(client.asking).toBe(true);
		});
	});
});
