import { afterEach, describe, expect, it, vi } from 'vitest';
import { readPages, readTexts } from './reading.ts';

/** When the site stops asking for Bluesky notifications: at the end of them, and as soon as they are not wanted. */

const NOW = Date.parse('2026-12-22T12:00:00Z');
const DAY = 86_400_000;

/** A page of one like, so many days old, with more after it unless it is the last. */
const page = (n: number, days = 0, last = false) => ({
	...(last ? {} : { cursor: `after ${n}` }),
	seenAt: new Date(NOW - n * DAY).toISOString(),
	notifications: [
		{
			uri: `at://did:plc:ada/app.bsky.feed.like/${n}`,
			reason: 'like',
			author: { did: 'did:plc:ada', handle: 'ada.test' },
			indexedAt: new Date(NOW - days * DAY).toISOString()
		}
	]
});
const how = { pages: 4, now: NOW, since: NOW - 30 * DAY };

afterEach(() => void vi.restoreAllMocks());

describe('reading the notifications', () => {
	it('follows the pages as far as it is to, and keeps how far the first says they have read', async () => {
		let n = 0;
		const ask = vi.fn(async (_cursor?: string) => page(n++));
		const read = await readPages(ask, { ...how, wanted: () => true });
		expect(ask.mock.calls).toEqual([[undefined], ['after 0'], ['after 1'], ['after 2']]);
		expect(read?.items).toHaveLength(4);
		expect(read?.seenAt).toBe(NOW);
	});

	it('stops at the last page, and at one older than it is to go', async () => {
		const last = vi.fn(async () => page(0, 0, true));
		await readPages(last, { ...how, wanted: () => true });
		expect(last).toHaveBeenCalledOnce();
		const old = vi.fn(async () => page(0, 31));
		await readPages(old, { ...how, wanted: () => true });
		expect(old).toHaveBeenCalledOnce();
	});

	it('asks for no more, and keeps nothing, once they are disconnected', async () => {
		let wanted = true;
		const ask = vi.fn(async () => {
			wanted = false;
			return page(0);
		});
		expect(await readPages(ask, { ...how, wanted: () => wanted })).toBeNull();
		expect(ask).toHaveBeenCalledOnce();
	});

	it('lets go of a last page that answers too late', async () => {
		let wanted = true;
		const ask = async () => {
			wanted = false;
			return page(0, 0, true);
		};
		expect(await readPages(ask, { ...how, wanted: () => wanted })).toBeNull();
	});
});

describe('reading the posts they are about', () => {
	const uris = ['a', 'b', 'c', 'd', 'e'];
	const posts = (some: string[]) => some.map((uri) => ({ uri, record: { text: `post ${uri}` } }));

	it('asks for so many at a time', async () => {
		const ask = vi.fn(async (some: string[]) => posts(some));
		const found = await readTexts(uris, 2, ask, () => true);
		expect(ask.mock.calls).toEqual([[['a', 'b']], [['c', 'd']], [['e']]]);
		expect(found?.get('e')).toBe('post e');
	});

	it('asks for no more once they are disconnected', async () => {
		let wanted = true;
		const ask = vi.fn(async (some: string[]) => {
			wanted = false;
			return posts(some);
		});
		expect(await readTexts(uris, 2, ask, () => wanted)).toBeNull();
		expect(ask).toHaveBeenCalledOnce();
	});

	it('keeps what came before some that could not be had', async () => {
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		const ask = async (some: string[]) => {
			if (some.includes('c')) throw new Error('Down');
			return posts(some);
		};
		const found = await readTexts(uris, 2, ask, () => true);
		expect([...(found?.keys() ?? [])]).toEqual(['a', 'b']);
	});
});
