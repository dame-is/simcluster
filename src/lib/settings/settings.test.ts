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

	it('reads the account once the code for it loads, and saves what was changed meanwhile', async () => {
		const warned = vi.spyOn(console, 'warn').mockImplementation(() => {});
		let failures = 1;
		vi.doMock('#lib/atproto/settings-space.ts', () => {
			if (failures-- > 0) throw new TypeError('Failed to fetch');
			return { SettingsSpace: fake.SettingsSpace };
		});
		fake.state.record = { presence: 'shown', theme: 'dark' };
		const { settings, theme } = await load();
		void settings.connect(session());
		await vi.advanceTimersByTimeAsync(1000);
		expect(settings.sync).toBe('error');
		expect(settings.known).toBe(false);
		settings.set({ presence: 'hidden' });
		await vi.advanceTimersByTimeAsync(10_000);
		expect(settings.sync).toBe('synced');
		expect(settings.known).toBe(true);
		expect(settings.hidden).toBe(true);
		expect(theme.choice).toBe('dark');
		expect(fake.state.writes).toEqual([{ presence: 'hidden' }]);
		warned.mockRestore();
	});

	it('saves a change made before the account has been read', async () => {
		fake.state.record = { theme: 'light' };
		const { settings, theme } = await load();
		const connecting = settings.connect(session());
		settings.set({ theme: 'dark' });
		await connecting;
		expect(theme.choice).toBe('dark');
		await vi.advanceTimersByTimeAsync(1000);
		expect(fake.state.writes).toEqual([{ theme: 'dark' }]);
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

	describe('when each room was looked at', () => {
		const NOW = Date.parse('2026-12-20T12:00:00Z');
		const H = 3_600_000;
		const iso = (t: number) => new Date(t).toISOString();
		const KEY = 'simcluster:rooms-looked:did:plc:me';

		beforeEach(() => vi.setSystemTime(NOW));

		async function loadLooked() {
			const loaded = await load();
			const { looked } = await import('#lib/news/looked.svelte.ts');
			return { ...loaded, looked };
		}

		it('takes up looks from another device', async () => {
			fake.state.record = {
				roomsLooked: { since: iso(NOW - 48 * H), rooms: [{ room: 'chat', at: iso(NOW - H) }] }
			};
			const { settings, looked } = await loadLooked();
			await settings.connect(session());
			expect(looked.since).toBe(NOW - 48 * H);
			expect(looked.at('chat')).toBe(NOW - H);
			expect(looked.at('forum')).toBe(NOW - 48 * H);
			// Nothing here was later, so nothing is written back.
			await vi.advanceTimersByTimeAsync(1000);
			expect(fake.state.writes).toEqual([]);
		});

		it('carries looks made in this browser into the account', async () => {
			localStorage.setItem(
				KEY,
				JSON.stringify({ since: NOW - 5 * H, rooms: { polls: NOW - 2 * H } })
			);
			fake.state.record = { roomsLooked: { rooms: [{ room: 'chat', at: iso(NOW - H) }] } };
			const { settings, looked } = await loadLooked();
			await settings.connect(session());
			expect(looked.at('chat')).toBe(NOW - H);
			await vi.advanceTimersByTimeAsync(1000);
			// What the account has is kept when this is written (recordOf, in ./prefs.ts).
			expect(fake.state.writes).toEqual([
				{
					roomsLooked: {
						since: iso(NOW - 5 * H),
						rooms: [{ room: 'polls', at: iso(NOW - 2 * H) }]
					}
				}
			]);
		});

		it('writes nothing for someone who has only signed in', async () => {
			const { settings, looked } = await loadLooked();
			await settings.connect(session());
			expect(looked.since).toBe(NOW);
			await vi.advanceTimersByTimeAsync(1000);
			expect(fake.state.writes).toEqual([]);
		});

		it('sends what was looked at on leaving a room, and not each time it is marked', async () => {
			const { settings, looked } = await loadLooked();
			await settings.connect(session());
			looked.mark('chat', NOW + 1000);
			await vi.advanceTimersByTimeAsync(30_000);
			looked.mark('chat', NOW + 31_000);
			await vi.advanceTimersByTimeAsync(1000);
			expect(fake.state.writes).toEqual([]);
			looked.flush();
			await vi.advanceTimersByTimeAsync(1000);
			expect(fake.state.writes).toEqual([
				{ roomsLooked: { since: iso(NOW), rooms: [{ room: 'chat', at: iso(NOW + 31_000) }] } }
			]);
			// Nothing new since: leaving again sends nothing.
			looked.flush();
			await vi.advanceTimersByTimeAsync(1000);
			expect(fake.state.writes).toHaveLength(1);
		});

		it('sends what was looked at every few minutes while a room stays open', async () => {
			const { settings, looked } = await loadLooked();
			await settings.connect(session());
			for (let minute = 1; minute <= 4; minute++) {
				await vi.advanceTimersByTimeAsync(60_000);
				looked.mark('chat', Date.now());
			}
			await vi.advanceTimersByTimeAsync(1000);
			expect(fake.state.writes).toHaveLength(1);
		});

		it('keeps no look at a room that never has anything new', async () => {
			const { settings, looked } = await loadLooked();
			await settings.connect(session());
			looked.mark('feed', NOW + 1000);
			looked.flush();
			await vi.advanceTimersByTimeAsync(1000);
			expect(looked.rooms).toEqual({});
			expect(fake.state.writes).toEqual([]);
		});
	});

	describe('announcements dismissed', () => {
		const uri = (rkey: string) => `at://did:plc:announcer/net.simcluster.announcement/${rkey}`;
		const list = async () => (await import('#lib/notifications/dismissed.svelte.ts')).dismissed;

		it('goes to the account, and is taken up from it on another device', async () => {
			const { settings } = await load();
			const dismissed = await list();
			await settings.connect(session());
			dismissed.add(uri('3a'));
			await vi.advanceTimersByTimeAsync(1000);
			expect(fake.state.writes).toEqual([{ announcementsDismissed: [uri('3a')] }]);
			fake.state.record = { announcementsDismissed: [uri('3b'), uri('3a')] };
			await settings.refresh();
			expect(dismissed.uris).toEqual([uri('3b'), uri('3a')]);
			await vi.advanceTimersByTimeAsync(1000);
			expect(fake.state.writes).toHaveLength(1);
		});

		it('catches the account up with what was dismissed while it could not be reached', async () => {
			const warned = vi.spyOn(console, 'warn').mockImplementation(() => {});
			fake.state.refuse = { error: 'ScopeMissingError', status: 403 };
			const first = await load();
			await first.settings.connect(session());
			(await list()).add(uri('3b'));
			vi.resetModules();
			fake.state.refuse = null;
			fake.state.record = { announcementsDismissed: [uri('3a')] };
			const again = await load();
			await again.settings.connect(session());
			expect((await list()).uris).toEqual([uri('3b'), uri('3a')]);
			await vi.advanceTimersByTimeAsync(1000);
			// What this browser had is sent, and put together with the record as it is written (./prefs.ts).
			expect(fake.state.writes).toEqual([{ announcementsDismissed: [uri('3b')] }]);
			warned.mockRestore();
		});
	});

	describe('whether Bluesky notifications are disconnected', () => {
		const off = async () =>
			(await import('#lib/notifications/disconnected.svelte.ts')).disconnected;

		it('goes to the account, and is taken up from it on another device', async () => {
			const { settings } = await load();
			const disconnected = await off();
			await settings.connect(session());
			expect(disconnected.known).toBe(true);
			disconnected.set(true);
			await vi.advanceTimersByTimeAsync(1000);
			expect(fake.state.writes).toEqual([{ blueskyNotifications: 'hide' }]);
			fake.state.record = { blueskyNotifications: 'show' };
			await settings.refresh();
			expect(disconnected.yes).toBe(false);
			await vi.advanceTimersByTimeAsync(1000);
			expect(fake.state.writes).toHaveLength(1);
		});

		it('is not known in a new browser until the account is read', async () => {
			fake.state.record = { blueskyNotifications: 'hide' };
			const { settings } = await load();
			const disconnected = await off();
			const connecting = settings.connect(session());
			expect(disconnected.known).toBe(false);
			await connecting;
			expect([disconnected.known, disconnected.yes]).toEqual([true, true]);
		});

		it('is not waited for when the account can’t be read, and holds in this browser', async () => {
			const warned = vi.spyOn(console, 'warn').mockImplementation(() => {});
			fake.state.refuse = { error: 'ScopeMissingError', status: 403 };
			const { settings } = await load();
			const disconnected = await off();
			await settings.connect(session());
			expect([disconnected.known, disconnected.yes]).toEqual([true, false]);
			disconnected.set(true);
			vi.resetModules();
			fake.state.refuse = null;
			const again = await load();
			await again.settings.connect(session());
			expect((await off()).yes).toBe(true);
			await vi.advanceTimersByTimeAsync(1000);
			expect(fake.state.writes).toEqual([{ blueskyNotifications: 'hide' }]);
			warned.mockRestore();
		});

		it('lets connecting them again win over the account, even chosen before it was read', async () => {
			fake.state.record = { blueskyNotifications: 'hide' };
			localStorage.setItem('simcluster:bluesky-notes-disconnected:did:plc:me', 'asked');
			const { settings } = await load();
			const disconnected = await off();
			// Back from their server, before the settings have been told who is signed in.
			disconnected.use('did:plc:me');
			disconnected.allowed();
			await settings.connect(session());
			expect(disconnected.yes).toBe(false);
			await vi.advanceTimersByTimeAsync(1000);
			expect(fake.state.writes).toEqual([{ blueskyNotifications: 'show' }]);
		});
	});

	describe('which rooms are watched', () => {
		const KEY = 'simcluster:room-news:did:plc:me';
		const muted = { rooms: [{ room: 'arcade', mode: 'mute' }] };

		async function loadWatching() {
			const loaded = await load();
			const { watching } = await import('#lib/news/watch.svelte.ts');
			return { ...loaded, watching };
		}

		it('takes up the account’s choices on signing in, and keeps them in this browser', async () => {
			fake.state.record = { roomNews: { pulls: false, rooms: muted.rooms } };
			const { settings, watching } = await loadWatching();
			await settings.connect(session());
			expect(watching.pulls).toBe(false);
			expect(watching.modeOf('arcade')).toBe('mute');
			expect(watching.modeOf('chat')).toBe('watch');
			expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({ pulls: false, rooms: muted.rooms });
			await vi.advanceTimersByTimeAsync(1000);
			expect(fake.state.writes).toEqual([]);
		});

		it('sends a change to the account, and starting again as a choice of its own', async () => {
			const { settings, watching } = await loadWatching();
			await settings.connect(session());
			watching.setMode('arcade', 'mute');
			watching.setMode('polls', 'count');
			await vi.advanceTimersByTimeAsync(1000);
			expect(fake.state.writes).toEqual([
				{
					roomNews: {
						rooms: [
							{ room: 'arcade', mode: 'mute' },
							{ room: 'polls', mode: 'count' }
						]
					}
				}
			]);
			watching.reset();
			await vi.advanceTimersByTimeAsync(1000);
			// Written, not taken away: so a browser that still has the old choices doesn't put them back.
			expect(fake.state.writes[1]).toEqual({ roomNews: { rooms: [] } });
			expect(watching.changed).toBe(false);
		});

		it('adds choices made in this browser to an account that has none', async () => {
			localStorage.setItem(KEY, JSON.stringify(muted));
			fake.state.record = { theme: 'dark' };
			const { settings, watching } = await loadWatching();
			await settings.connect(session());
			expect(watching.modeOf('arcade')).toBe('mute');
			await vi.advanceTimersByTimeAsync(1000);
			expect(fake.state.writes).toEqual([{ roomNews: muted }]);
		});

		it('lets the account’s choices win over this browser’s', async () => {
			localStorage.setItem(KEY, JSON.stringify(muted));
			fake.state.record = { roomNews: { rooms: [] } };
			const { settings, watching } = await loadWatching();
			// Known from this browser before the account has been read.
			const connecting = settings.connect(session());
			expect(watching.modeOf('arcade')).toBe('mute');
			await connecting;
			expect(watching.modeOf('arcade')).toBe('watch');
			await vi.advanceTimersByTimeAsync(1000);
			expect(fake.state.writes).toEqual([]);
		});

		it('chooses nothing for someone signed out', async () => {
			const { watching } = await loadWatching();
			watching.setMode('arcade', 'mute');
			expect(watching.modeOf('arcade')).toBe('watch');
			await vi.advanceTimersByTimeAsync(1000);
			expect(fake.state.writes).toEqual([]);
		});
	});
});
