import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { OAuthSession } from '@atproto/oauth-client-browser';
import { PhotoSpace } from '#lib/photos/space.svelte.ts';
import { RainshareSpace } from '#lib/rainshare/space.svelte.ts';
import { keyOf } from './addresses.ts';
import { GRAIN, GROUP, LABEL, RAINSHARE } from './config.ts';
import type { Copied } from './copy.ts';
import { labelRecord } from './labels.ts';

/**
 * The group's labels in a space that opens in a room of its own, against a
 * pretend copy of the space: hiding something there, as Photos and the
 * Rainshare board show it.
 */

const fake = vi.hoisted(() => ({
	recs: new Map<string, unknown>(),
	changed: (_repo: string) => {}
}));

vi.mock('@atproto/lex-space', () => ({ SpaceClient: { openSpace: () => ({}) } }));
vi.mock('./copy.ts', () => ({
	SpaceCopy: class {
		recs = fake.recs;
		constructor(_space: unknown, options: { changed: (repo: string) => void }) {
			fake.changed = options.changed;
		}
		ask() {}
		close() {}
		drop() {}
		restore = async () => true;
		round = async () => {};
	}
}));

const ADA = 'did:plc:ada';
const session = { did: 'did:plc:me', fetchHandler: vi.fn() } as unknown as OAuthSession;
const at = (space: string, collection: string) => `${space}/${ADA}/${collection}/1`;

/** One of Ada's records, held as if it had been read. */
function hold(collection: string, value: Record<string, unknown>) {
	const rec: Copied = {
		repo: ADA,
		collection,
		rkey: '1',
		value: { $type: collection, createdAt: '2026-12-20T12:00:00.000Z', ...value },
		cid: 'bafy'
	};
	fake.recs.set(keyOf(ADA, collection, '1'), rec);
}

beforeEach(() => {
	vi.useFakeTimers();
	vi.stubGlobal('document', {
		visibilityState: 'visible',
		addEventListener() {},
		removeEventListener() {}
	});
	fake.recs.clear();
});
afterEach(() => {
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

it('hides an ask at once, holds it over a pull that hasn’t got the label yet, and shows it again', async () => {
	hold(RAINSHARE.collections.seed, { title: 'A lamp', spec: 'It should glow.' });
	const board = new RainshareSpace(session);
	await vi.advanceTimersByTimeAsync(0);
	const titles = () => board.asks.map((ask) => ask.value.title);
	expect(titles()).toEqual(['A lamp']);

	const sent = Promise.withResolvers<void>();
	const label = labelRecord(at(RAINSHARE.space, RAINSHARE.collections.seed), '!hide');
	const hiding = board.asGroup('k', label, () => sent.promise);
	expect(titles()).toEqual([]);
	sent.resolve();
	await hiding;
	fake.recs.delete(keyOf(GROUP.did, LABEL, 'k'));
	fake.changed(GROUP.did);
	expect(titles()).toEqual([]);

	await board.asGroup('k', null, async () => {});
	expect(titles()).toEqual(['A lamp']);
	board.close();
});

it('puts an album back when the group’s host refuses to hide it, and passes that on', async () => {
	hold(GRAIN.collections.gallery, { title: 'Holiday' });
	const pool = new PhotoSpace({ ...session, did: ADA } as unknown as OAuthSession);
	await vi.advanceTimersByTimeAsync(0);
	const titles = () => pool.albums.map((album) => album.title);
	expect(titles()).toEqual(['Holiday']);

	const sent = Promise.withResolvers<void>();
	const label = labelRecord(at(GRAIN.space, GRAIN.collections.gallery), '!hide');
	const hiding = pool.asGroup('k', label, () => sent.promise);
	expect(titles()).toEqual([]);
	sent.reject(new Error('refused'));
	await expect(hiding).rejects.toThrow('refused');
	expect(titles()).toEqual(['Holiday']);
	pool.close();
});
