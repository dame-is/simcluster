import { describe, expect, it } from 'vitest';
import { readOptout } from './backfill.ts';
import { CrossingsClock, MISSING_RETRY_MS } from './crossings.ts';
import { quiet, type Log } from './log.ts';
import { StoreError } from './store.ts';

function logged() {
	const lines: string[] = [];
	const log: Log = {
		debug: () => {},
		info: (l) => lines.push(l),
		warn: (l) => lines.push(l),
		error: (l) => lines.push(l)
	};
	return { lines, log };
}

const answers = (...replies: (unknown | Error)[]) => {
	const calls: string[] = [];
	return {
		calls,
		rpc: async <T>(fn: string): Promise<T> => {
			calls.push(fn);
			const next = replies.shift();
			if (next instanceof Error) throw next;
			return next as T;
		}
	};
};

describe('the Crossings clock', () => {
	it('calls crossings_tick and says when it found something', async () => {
		const { lines, log } = logged();
		const store = answers(
			{ opted_out: 0, opted_in: 0, purged: 0, seasons: [] },
			{ seasons: [{ season: 's1', exchanges: 2, mutuals: 0, through: 10 }] }
		);
		const clock = new CrossingsClock(store, log);
		await clock.tick(0);
		expect(lines).toEqual([]);
		await clock.tick(60_000);
		expect(store.calls).toEqual(['crossings_tick', 'crossings_tick']);
		expect(lines).toHaveLength(1);
		expect(lines[0]).toMatch(/"exchanges":2/);
	});

	it('without the migration, says so once and asks again hourly', async () => {
		const { lines, log } = logged();
		const missing = () => new StoreError('POST rpc/crossings_tick: 404 PGRST202', 404);
		const store = answers(missing(), missing(), { seasons: [] });
		const clock = new CrossingsClock(store, log);

		expect(await clock.tick(0)).toBeNull();
		expect(await clock.tick(60_000)).toBeNull();
		expect(store.calls).toHaveLength(1);
		expect(lines).toHaveLength(1);
		expect(lines[0]).toMatch(/003_crossings\.sql/);

		await clock.tick(MISSING_RETRY_MS);
		expect(store.calls).toHaveLength(2);
		expect(lines).toHaveLength(1);

		expect(await clock.tick(2 * MISSING_RETRY_MS)).toEqual({ seasons: [] });
		expect(lines.at(-1)).toMatch(/Crossings is on/);
	});

	it('throws anything else, for the consumer to log', async () => {
		const { log } = logged();
		const clock = new CrossingsClock(answers(new StoreError('boom', 500)), log);
		await expect(clock.tick(0)).rejects.toThrow('boom');
	});
});

describe('the daily read of the opt-out record', () => {
	const page = (records: unknown[]) => async () => ({
		status: 200,
		body: { records },
		headers: new Headers()
	});
	const calls: { fn: string; args: Record<string, unknown> }[] = [];
	const store = {
		rpc: async <T>(fn: string, args: Record<string, unknown> = {}): Promise<T> => {
			calls.push({ fn, args });
			return (args.p_has as T) ?? (false as T);
		}
	};

	it('says when an account has one, and when it made it', async () => {
		calls.length = 0;
		const got = await readOptout(
			store,
			quiet,
			'did:plc:o1',
			'https://pds.example',
			{ missing: false },
			page([
				{
					uri: 'at://did:plc:o1/net.simcluster.optout/3lbxyz2222222',
					value: { createdAt: '2026-12-20T10:00:00Z' }
				}
			])
		);
		expect(got).toBe(true);
		expect(calls[0].fn).toBe('reconcile_optout');
		expect(calls[0].args).toMatchObject({
			p_did: 'did:plc:o1',
			p_has: true,
			p_made: '2026-12-20T10:00:00.000Z'
		});
	});

	it('gives no time for one dated outside the years Postgres can store', async () => {
		calls.length = 0;
		await readOptout(
			store,
			quiet,
			'did:plc:o1',
			'https://pds.example',
			{ missing: false },
			page([
				{
					uri: 'at://did:plc:o1/net.simcluster.optout/3lbxyz2222222',
					value: { createdAt: '+275760-01-01T00:00:00Z' }
				}
			])
		);
		expect(calls[0].args).toMatchObject({ p_has: true, p_made: null });
	});

	it('and when it has none', async () => {
		calls.length = 0;
		await readOptout(
			store,
			quiet,
			'did:plc:b1',
			'https://pds.example',
			{ missing: false },
			page([])
		);
		expect(calls[0].args).toMatchObject({ p_has: false, p_made: null });
	});

	it('leaves things alone when the PDS cannot list it', async () => {
		calls.length = 0;
		const down = async () => ({ status: 500, body: null, headers: new Headers() });
		const got = await readOptout(
			store,
			quiet,
			'did:plc:b1',
			'https://pds.example',
			{ missing: false },
			down
		);
		expect(got).toBeNull();
		expect(calls).toHaveLength(0);
	});

	it('stops asking once the schema turns out not to have Crossings', async () => {
		const state = { missing: false };
		const without = {
			rpc: async () => {
				throw new StoreError('POST rpc/reconcile_optout: 404', 404);
			}
		};
		expect(await readOptout(without, quiet, 'did:plc:b1', 'https://p', state, page([]))).toBeNull();
		expect(state.missing).toBe(true);
		calls.length = 0;
		expect(await readOptout(store, quiet, 'did:plc:b2', 'https://p', state, page([]))).toBeNull();
		expect(calls).toHaveLength(0);
	});
});
