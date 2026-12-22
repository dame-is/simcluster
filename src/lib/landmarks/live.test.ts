import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TopChickenFile } from './topChicken.ts';

/** How long a room waits for what is newer than its file (./live.ts). */

const FILE = { gathered: '2026-12-20', bot: 'did:plc:bot', crowns: [] };

/** What Bluesky does when asked for the crowns since. */
let bluesky: () => Promise<Response>;

beforeEach(() => {
	vi.resetModules();
	vi.useFakeTimers();
	vi.stubGlobal('fetch', async (url: string | URL) =>
		String(url).includes('landmarks/top-chicken.json') ? Response.json(FILE) : bluesky()
	);
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe('topping up a room’s file', () => {
	it('is live when Bluesky answers', async () => {
		bluesky = async () => Response.json({ feed: [] });
		const { loadTopChicken } = await import('./live.ts');
		expect(await loadTopChicken()).toEqual({ ...FILE, live: true });
	});

	it('opens the room on its file when the answer takes too long', async () => {
		bluesky = () => new Promise(() => {});
		const { loadTopChicken } = await import('./live.ts');
		let opened: (TopChickenFile & { live: boolean }) | undefined;
		void loadTopChicken().then((file) => (opened = file));
		await vi.advanceTimersByTimeAsync(10_000);
		expect(opened).toEqual({ ...FILE, live: false });
	});
});
