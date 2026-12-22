/**
 * The daily read of every account's follows and blocks (backfill.ts), with the
 * servers and Supabase stood in for: an account that can't be read is left for
 * the next day by itself, and the others are read.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { ACCOUNT_MS, graphPass } from './backfill.ts';
import type { Config } from './config.ts';
import { quiet } from './log.ts';
import { FOLLOW, POST } from './parse.ts';
import type { Store } from './store.ts';

const ADA = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa';
const BO = 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb';

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

const json = (body: unknown) => new Response(JSON.stringify(body));

/** A read of two accounts: Ada's server answers as `ada` does, and Bo's has one follow, of Ada. */
function readBoth(ada: (url: URL) => Response, source: 'backfill' | 'reconcile' = 'reconcile') {
	vi.stubGlobal('fetch', async (address: string) => {
		const url = new URL(address);
		if (url.hostname === 'ada.example.com') return ada(url);
		if (url.hostname === 'plc.example.com') {
			const serviceEndpoint = 'https://ada.example.com';
			return json({ id: ADA, service: [{ id: '#atproto_pds', serviceEndpoint }] });
		}
		const follow = { uri: `at://${BO}/${FOLLOW}/3lbcdefghij2a`, value: { subject: ADA } };
		return json({ records: url.searchParams.get('collection') === FOLLOW ? [follow] : [] });
	});
	const calls: { fn: string; args: Record<string, any> }[] = [];
	const store = {
		selectAll: async () => [
			{ did: ADA, pds: 'https://ada.example.com', member: true },
			{ did: BO, pds: 'https://bo.example.com', member: true }
		],
		rpc: async (fn: string, args: Record<string, any>) => {
			calls.push({ fn, args });
			return 0;
		}
	} as unknown as Store;
	const config = {
		concurrency: 2,
		backfillDays: 7,
		plc: 'https://plc.example.com',
		orbitMin: 1,
		collections: [POST]
	} as Config;
	const done = graphPass({ store, log: quiet, config, source });
	const wrote = (fn: string) => calls.filter((c) => c.fn === fn).map((c) => c.args);
	return { done, wrote };
}

describe('reading everyone’s follows and blocks', () => {
	it('leaves an account as it was when its server’s good answer has no list', async () => {
		const { done, wrote } = readBoth(() => json({ message: 'Down for maintenance' }));
		expect(await done).toMatchObject({ read: 1, failed: [{ did: ADA }] });
		expect(wrote('reconcile_graph').map((a) => a.p_actor)).toEqual([BO]);
		expect(wrote('reconcile_optout').map((a) => a.p_did)).toEqual([BO]);
	});

	it('leaves an account for the next day when its list is longer than is kept', async () => {
		let pages = 0;
		const value = { subject: BO };
		const { done, wrote } = readBoth(() => {
			const uri = `at://${ADA}/${'x'.repeat(60_000)}/3lbcdefghij2a`;
			return json({ cursor: String(pages++), records: Array(100).fill({ uri, value }) });
		});
		const { read, failed } = await done;
		expect(read).toBe(1);
		expect(failed).toEqual([{ did: ADA, error: expect.stringMatching(/too much to keep/) }]);
		expect(pages).toBe(3);
		expect(wrote('reconcile_graph').map((a) => a.p_actor)).toEqual([BO]);
	});

	it('leaves an account for the next day when half an hour has gone', async () => {
		vi.useFakeTimers();
		let asked = 0;
		const { done, wrote } = readBoth(() => {
			if (asked++ % 2 === 0)
				return new Response(null, { status: 429, headers: { 'retry-after': '300' } });
			const uri = `at://${ADA}/${FOLLOW}/${asked}`;
			return json({ cursor: String(asked), records: [{ uri, value: { subject: BO } }] });
		});
		await vi.advanceTimersByTimeAsync(ACCOUNT_MS);
		expect(await done).toMatchObject({ read: 1, failed: [{ did: ADA }] });
		expect(wrote('reconcile_graph').map((a) => a.p_actor)).toEqual([BO]);
	});

	it('writes recent records as they come, 500 at a time', async () => {
		let pages = 0;
		const { done, wrote } = readBoth((url) => {
			if (url.searchParams.get('collection') !== POST) return json({ records: [] });
			const value = { text: 'hello', createdAt: new Date().toISOString() };
			const records = Array.from({ length: 100 }, (_, i) => ({
				uri: `at://${ADA}/${POST}/${pages}-${i}`,
				value
			}));
			// The seventh page can't be read, and the 500 before it are kept.
			return ++pages < 7 ? json({ cursor: String(pages), records }) : json({});
		}, 'backfill');
		expect(await done).toMatchObject({ read: 1, failed: [{ did: ADA }] });
		expect(wrote('ingest').map((a) => a.p_events.length)).toEqual([500]);
	});
});
