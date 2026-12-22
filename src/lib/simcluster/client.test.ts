import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	checkPulse,
	PAGE_ROWS,
	PUBLISHABLE_KEY,
	ReadError,
	readAddress,
	readPulse,
	readRows,
	readValue,
	REST_URL
} from './client.ts';

type Call = { url: string; init: RequestInit };

/** A fetch that answers each request with the next of `answers`, and keeps what it was asked. */
function fake(...answers: (Response | Error | ((url: string) => Response))[]) {
	const calls: Call[] = [];
	const fetcher = (async (url: string, init: RequestInit) => {
		calls.push({ url, init });
		const next = answers.shift();
		if (!next) throw new Error('no more answers');
		if (next instanceof Error) throw next;
		return typeof next === 'function' ? next(url) : next;
	}) as typeof fetch;
	return { fetcher, calls };
}

const json = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), {
		status,
		headers: { 'Content-Type': 'application/json' }
	});

const flow = (day: string, kind: string, from: string, to: string, n: number) => ({
	day,
	kind,
	from_community: from,
	to_community: to,
	n
});

const FLOWS = {
	select: ['day', 'kind', 'from_community', 'to_community', 'n'],
	order: ['day', 'kind', 'from_community', 'to_community']
} as const;

afterEach(() => vi.restoreAllMocks());

describe('readAddress', () => {
	it('names the columns, the filters, the order and the page', () => {
		const url = new URL(
			readAddress(
				'daily_community_flows',
				{
					select: ['kind', 'n'],
					where: [
						['day', 'eq.2026-12-18'],
						['to_community', 'neq.outside']
					],
					order: ['kind', 'n.desc']
				},
				2000,
				1000
			)
		);
		expect(`${url.origin}${url.pathname}`).toBe(`${REST_URL}/daily_community_flows`);
		expect(url.searchParams.get('select')).toBe('kind,n');
		expect(url.searchParams.get('day')).toBe('eq.2026-12-18');
		expect(url.searchParams.get('to_community')).toBe('neq.outside');
		expect(url.searchParams.get('order')).toBe('kind,n.desc');
		expect(url.searchParams.get('limit')).toBe('1000');
		expect(url.searchParams.get('offset')).toBe('2000');
	});

	it('leaves the offset out of the first page, and keeps a column named twice', () => {
		const url = new URL(
			readAddress(
				'daily_cluster_flows',
				{
					select: ['day'],
					where: [
						['day', 'gte.2026-12-14'],
						['day', 'lt.2026-12-21']
					],
					order: ['day']
				},
				0,
				10
			)
		);
		expect(url.searchParams.has('offset')).toBe(false);
		expect(url.searchParams.getAll('day')).toEqual(['gte.2026-12-14', 'lt.2026-12-21']);
	});
});

describe('readRows', () => {
	it('sends the publishable key and the schema, and checks each row', async () => {
		const { fetcher, calls } = fake(json([flow('2026-12-18', 'like', 'A', 'B', 12)]));
		const rows = await readRows('daily_community_flows', FLOWS, { fetch: fetcher });
		expect(rows).toEqual([flow('2026-12-18', 'like', 'A', 'B', 12)]);
		expect(calls).toHaveLength(1);
		const headers = calls[0].init.headers as Record<string, string>;
		expect(headers.apikey).toBe(PUBLISHABLE_KEY);
		expect(headers['Accept-Profile']).toBe('simcluster');
		expect(headers.Authorization).toBeUndefined();
		expect(calls[0].init.method ?? 'GET').toBe('GET');
	});

	it('reads page after page until a short one', async () => {
		const page = (start: number, count: number) =>
			Array.from({ length: count }, (_, i) => flow('2026-12-18', 'like', 'A', 'B', start + i));
		const { fetcher, calls } = fake(json(page(0, 3)), json(page(3, 3)), json(page(6, 1)));
		const rows = await readRows('daily_community_flows', FLOWS, { fetch: fetcher, page: 3 });
		expect(rows.map((r) => r.n)).toEqual([0, 1, 2, 3, 4, 5, 6]);
		expect(calls.map((c) => new URL(c.url).searchParams.get('offset'))).toEqual([null, '3', '6']);
		expect(calls.map((c) => new URL(c.url).searchParams.get('limit'))).toEqual(['3', '3', '3']);
	});

	it('asks once more after a full page, and stops at an empty one', async () => {
		const { fetcher, calls } = fake(
			json([flow('2026-12-18', 'like', 'A', 'B', 1), flow('2026-12-18', 'like', 'B', 'A', 2)]),
			json([])
		);
		const rows = await readRows('daily_community_flows', FLOWS, { fetch: fetcher, page: 2 });
		expect(rows).toHaveLength(2);
		expect(calls).toHaveLength(2);
	});

	it('never asks for more than a page Supabase will send', async () => {
		const { fetcher, calls } = fake(json([]));
		await readRows('daily_community_flows', FLOWS, { fetch: fetcher, page: 5000 });
		expect(new URL(calls[0].url).searchParams.get('limit')).toBe(String(PAGE_ROWS));
	});

	it('stops with an error past the most rows allowed', async () => {
		const many = Array.from({ length: 4 }, (_, i) => flow('2026-12-18', 'like', 'A', 'B', i));
		const { fetcher } = fake(json(many), json(many));
		const read = readRows('daily_community_flows', FLOWS, { fetch: fetcher, page: 4, most: 6 });
		await expect(read).rejects.toMatchObject({ problem: 'too-many' });
	});

	it('says which row and column is wrong', async () => {
		const { fetcher } = fake(
			json([
				flow('2026-12-18', 'like', 'A', 'B', 1),
				{ ...flow('2026-12-18', 'like', 'A', 'C', 2), n: '2' }
			])
		);
		const error = await readRows('daily_community_flows', FLOWS, { fetch: fetcher }).catch(
			(e) => e
		);
		expect(error).toBeInstanceOf(ReadError);
		expect(error.problem).toBe('shape');
		expect(error.message).toBe('daily_community_flows, row 2: n is "2", not a whole number.');
	});

	it('refuses a missing column and a bad day', async () => {
		const { kind: _, ...noKind } = flow('2026-12-18', 'like', 'A', 'B', 1);
		await expect(
			readRows('daily_community_flows', FLOWS, { fetch: fake(json([noKind])).fetcher })
		).rejects.toThrow('kind is missing, not text');
		await expect(
			readRows('daily_community_flows', FLOWS, {
				fetch: fake(json([flow('18/12/2026', 'like', 'A', 'B', 1)])).fetcher
			})
		).rejects.toThrow('day is "18/12/2026", not a day (YYYY-MM-DD)');
	});

	it('refuses an answer that is not a list of rows', async () => {
		await expect(
			readRows('daily_community_flows', FLOWS, { fetch: fake(json({ rows: [] })).fetcher })
		).rejects.toMatchObject({ problem: 'shape' });
		await expect(
			readRows('daily_community_flows', FLOWS, {
				fetch: fake(new Response('<html>', { status: 200 })).fetcher
			})
		).rejects.toThrow('wasn’t JSON');
		await expect(
			readRows('daily_community_flows', FLOWS, { fetch: fake(json(['A'])).fetcher })
		).rejects.toThrow('row 1: not a row');
	});

	it('refuses a page longer than it asked for', async () => {
		const three = Array.from({ length: 3 }, (_, i) => flow('2026-12-18', 'like', 'A', 'B', i));
		await expect(
			readRows('daily_community_flows', FLOWS, { fetch: fake(json(three)).fetcher, page: 2 })
		).rejects.toThrow('sent 3 rows when 2 were asked for');
	});

	it('passes on what the server says when it refuses', async () => {
		const { fetcher } = fake(
			json(
				{
					code: 'PGRST205',
					message: "Could not find the table 'simcluster.daily_flowz' in the schema cache",
					hint: null
				},
				404
			)
		);
		const error = await readRows('daily_community_flows', FLOWS, { fetch: fetcher }).catch(
			(e) => e
		);
		expect(error).toBeInstanceOf(ReadError);
		expect(error.problem).toBe('refused');
		expect(error.status).toBe(404);
		expect(error.message).toContain('404');
		expect(error.message).toContain('PGRST205');
		expect(error.message).toContain("Could not find the table 'simcluster.daily_flowz'");
	});

	it('says so when the server cannot be reached', async () => {
		const { fetcher } = fake(new TypeError('Failed to fetch'));
		await expect(
			readRows('daily_community_flows', FLOWS, { fetch: fetcher })
		).rejects.toMatchObject({ problem: 'unreachable', what: 'daily_community_flows' });
	});

	it('lets an abort through as it came', async () => {
		const abort = new DOMException('The operation was aborted.', 'AbortError');
		const { fetcher } = fake(abort);
		await expect(readRows('daily_community_flows', FLOWS, { fetch: fetcher })).rejects.toBe(abort);
	});

	it('gives up a read that never answers, and still lets go of one when the caller does', async () => {
		const limit = new AbortController();
		vi.spyOn(AbortSignal, 'timeout').mockReturnValue(limit.signal);
		const never = ((_: string, { signal }: RequestInit) =>
			new Promise((_, reject) => {
				signal?.addEventListener('abort', () => reject(signal.reason));
			})) as typeof fetch;

		const caller = new AbortController();
		const dropped = readRows('daily_community_flows', FLOWS, {
			fetch: never,
			signal: caller.signal
		});
		caller.abort();
		await expect(dropped).rejects.toBe(caller.signal.reason);

		const alone = readRows('daily_community_flows', FLOWS, { fetch: never });
		const held = readRows('daily_community_flows', FLOWS, {
			fetch: never,
			signal: new AbortController().signal
		});
		limit.abort(new DOMException('The operation timed out.', 'TimeoutError'));
		await expect(alone).rejects.toMatchObject({ name: 'ReadError', problem: 'unreachable' });
		await expect(held).rejects.toMatchObject({ name: 'ReadError', problem: 'unreachable' });
	});

	it('refuses to ask for a column it does not know', async () => {
		const { fetcher, calls } = fake(json([]));
		await expect(
			readRows(
				'daily_community_flows',
				// @ts-expect-error: not a column of daily_community_flows
				{ select: ['actors'], order: ['day'] },
				{ fetch: fetcher }
			)
		).rejects.toThrow('daily_community_flows has no actors');
		expect(calls).toHaveLength(0);
	});
});

describe('readValue', () => {
	it('reads times to milliseconds, with Postgres’s microseconds', () => {
		expect(readValue('time', '2026-12-20T17:10:47.524941+00:00')).toBe(
			Date.parse('2026-12-20T17:10:47.524Z')
		);
		expect(readValue('time', 'soon')).toBeUndefined();
		expect(readValue('time', 1797786647524)).toBeUndefined();
	});

	it('tells whole numbers, text and nulls apart', () => {
		expect(readValue('int', 3)).toBe(3);
		expect(readValue('int', 3.5)).toBeUndefined();
		expect(readValue('text?', null)).toBeNull();
		expect(readValue('text', null)).toBeUndefined();
		expect(readValue('bool', 'true')).toBeUndefined();
		expect(readValue('date', '2026-13-01')).toBeUndefined();
	});
});

const PULSE = {
	at: '2026-12-20T17:10:47.524941+00:00',
	minutes: 30,
	active: 147,
	members: 536,
	fresh: true,
	communities: { A: 47, B: 73, C: 27 },
	sample: []
};

describe('readPulse', () => {
	it('posts to rpc/pulse with the schema in Content-Profile and asks for no sample', async () => {
		const { fetcher, calls } = fake(json(PULSE));
		const pulse = await readPulse(30, { fetch: fetcher });
		expect(calls).toHaveLength(1);
		expect(calls[0].url).toBe(`${REST_URL}/rpc/pulse`);
		expect(calls[0].init.method).toBe('POST');
		const headers = calls[0].init.headers as Record<string, string>;
		expect(headers.apikey).toBe(PUBLISHABLE_KEY);
		expect(headers['Content-Profile']).toBe('simcluster');
		expect(headers['Content-Type']).toBe('application/json');
		expect(headers.Authorization).toBeUndefined();
		expect(JSON.parse(String(calls[0].init.body))).toEqual({ p_minutes: 30, p_sample: 0 });
		expect(pulse).toEqual({
			at: Date.parse('2026-12-20T17:10:47.524Z'),
			minutes: 30,
			active: 147,
			members: 536,
			fresh: true,
			communities: { A: 47, B: 73, C: 27 }
		});
	});

	it('keeps fresh false, so the room can say the count is stale', async () => {
		const { fetcher } = fake(json({ ...PULSE, fresh: false }));
		expect((await readPulse(30, { fetch: fetcher })).fresh).toBe(false);
	});

	it('says what is wrong with an answer of the wrong shape', () => {
		expect(() => checkPulse([])).toThrow('The pulse came back as something other than an object.');
		expect(() => checkPulse({ ...PULSE, active: '147' })).toThrow(
			'The pulse has active as "147", not a whole number.'
		);
		expect(() => checkPulse({ ...PULSE, fresh: 'yes' })).toThrow(
			'The pulse has fresh as "yes", not true or false.'
		);
		expect(() => checkPulse({ ...PULSE, at: 'soon' })).toThrow('The pulse has at as "soon"');
		expect(() => checkPulse({ ...PULSE, communities: [1] })).toThrow(
			'The pulse has communities as a list, not an object.'
		);
		expect(() => checkPulse({ ...PULSE, communities: { A: -1 } })).toThrow(
			'The pulse has community A as -1, not a whole number.'
		);
		const { members: _, ...missing } = PULSE;
		expect(() => checkPulse(missing)).toThrow('The pulse has members as missing');
	});

	it('names the pulse when the database refuses or can’t be reached', async () => {
		const refused = fake(json({ code: 'PGRST202', message: 'Could not find the function' }, 404));
		await expect(readPulse(30, { fetch: refused.fetcher })).rejects.toMatchObject({
			problem: 'refused',
			what: 'the pulse',
			status: 404
		});
		const away = fake(new TypeError('Failed to fetch'));
		const error = await readPulse(30, { fetch: away.fetcher }).catch((e: unknown) => e);
		expect(error).toBeInstanceOf(ReadError);
		expect((error as ReadError).message).toBe(
			'Couldn’t reach the cluster’s database to read the pulse. Check the connection and try again.'
		);
	});
});
