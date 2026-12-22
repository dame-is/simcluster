import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Crown } from './topChicken.ts';

/**
 * What a room shows first, and what takes its place (./live.ts), and the
 * same for the crowns in the Directory (./crowns.svelte.ts).
 */

const crown = (did: string, day: string, likes: number): Crown => ({
	at: `2026-12-${day}T12:00:00.000Z`,
	post: `at://did:plc:bot/app.bsky.feed.post/${day}`,
	did,
	handle: `${did.slice(8)}.test`,
	likes,
	win: null,
	record: false
});
const ANN = 'did:plc:ann';
const BEA = 'did:plc:bea';
const FILE = {
	gathered: '2026-12-20T00:00:00.000Z',
	bot: 'did:plc:bot',
	crowns: [crown(ANN, '18', 100), crown(ANN, '19', 90)]
};

/** The bot's post crowning Bea on the 20th, as the AppView lists it. */
const announced = () =>
	Response.json({
		feed: [
			{
				post: {
					uri: 'at://did:plc:bot/app.bsky.feed.post/20',
					author: { did: 'did:plc:bot' },
					record: {
						text: '🐔 New Top Chicken! @bea.test’s post got 200 likes.',
						createdAt: '2026-12-20T12:00:00.000Z',
						facets: [{ features: [{ $type: 'app.bsky.richtext.facet#mention', did: BEA }] }]
					}
				}
			}
		]
	});

/** What the site and Bluesky do when asked for the file and for the crowns since. */
let site: () => Promise<Response>;
let bluesky: () => Promise<Response>;

beforeEach(() => {
	vi.resetModules();
	vi.useFakeTimers();
	site = async () => Response.json(FILE);
	vi.stubGlobal('fetch', (url: string | URL) =>
		String(url).includes('landmarks/top-chicken.json') ? site() : bluesky()
	);
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe('a room’s file', () => {
	it('is there while the top-up is still on its way, and says so', async () => {
		bluesky = () => new Promise(() => {});
		const { loadTopChicken } = await import('./live.ts');
		expect(await loadTopChicken().saved).toEqual({ ...FILE, live: null });
	});

	it('is followed by the topped-up one', async () => {
		bluesky = async () => announced();
		const { loadTopChicken } = await import('./live.ts');
		const topped = await loadTopChicken().topped;
		expect(topped.live).toBe(true);
		expect(topped.crowns.map((c) => c.did)).toEqual([ANN, ANN, BEA]);
	});

	it('stays as it was when the top-up fails', async () => {
		bluesky = async () => new Response(null, { status: 503 });
		const { loadTopChicken } = await import('./live.ts');
		expect(await loadTopChicken().topped).toEqual({ ...FILE, live: false });
	});

	it('stays as it was when the top-up takes too long, even if it comes after all', async () => {
		let answer = (_: Response) => {};
		bluesky = () => new Promise((resolve) => (answer = resolve));
		const { follow, loadTopChicken } = await import('./live.ts');
		const shown: unknown[] = [];
		follow(
			loadTopChicken(),
			(file) => shown.push([file.crowns.length, file.live]),
			() => {}
		);
		await vi.advanceTimersByTimeAsync(10_000);
		answer(announced());
		await vi.advanceTimersByTimeAsync(10_000);
		expect(shown).toEqual([
			[2, null],
			[2, false]
		]);
	});

	it('is asked for again after it didn’t load', async () => {
		bluesky = async () => announced();
		site = async () => new Response(null, { status: 500 });
		const { follow, loadTopChicken } = await import('./live.ts');
		const failed = vi.fn();
		follow(loadTopChicken(), () => {}, failed);
		await vi.advanceTimersByTimeAsync(0);
		expect(failed).toHaveBeenCalledOnce();
		site = async () => Response.json(FILE);
		expect((await loadTopChicken().topped).crowns).toHaveLength(3);
	});
});

describe('the crowns beside a name in the Directory', () => {
	it('are the file’s until the top-up comes, then the newer ones', async () => {
		let answer = (_: Response) => {};
		bluesky = () => new Promise((resolve) => (answer = resolve));
		const { crownsOf, holdsRecord, reigns } = await import('./crowns.svelte.ts');
		crownsOf(ANN);
		await vi.advanceTimersByTimeAsync(0);
		expect(crownsOf(ANN)?.crowns).toHaveLength(2);
		expect([reigns(ANN), holdsRecord(ANN), crownsOf(BEA)]).toEqual([true, true, undefined]);

		answer(announced());
		await vi.advanceTimersByTimeAsync(0);
		expect(crownsOf(ANN)?.crowns).toHaveLength(2);
		expect(crownsOf(BEA)?.crowns).toHaveLength(1);
		expect([reigns(ANN), reigns(BEA), holdsRecord(BEA)]).toEqual([false, true, true]);
	});
});
