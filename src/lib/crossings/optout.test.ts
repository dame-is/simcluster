import { describe, expect, it } from 'vitest';
import type { Fetcher } from '#lib/atproto/xrpc.ts';
import { optIn, optOut, optoutRecord, readOptout } from './optout.ts';

type Call = { url: string; body: Record<string, unknown> | null };
const COLLECTION = 'net.simcluster.optout';

/** A pretend server holding one repo's opt-out records, by key. */
function server(start: Record<string, Record<string, unknown>> = {}, pageSize = 100) {
	const records = new Map(Object.entries(start));
	const calls: Call[] = [];
	let made = 0;
	const session: Fetcher = {
		async fetchHandler(url, init) {
			const body = init?.body ? JSON.parse(init.body as string) : null;
			calls.push({ url, body });
			const reply = (status: number, value: unknown) =>
				new Response(JSON.stringify(value), { status });
			if (url.startsWith('/xrpc/com.atproto.repo.listRecords')) {
				const query = new URL(url, 'https://pds.example').searchParams;
				const keys = [...records.keys()].sort().reverse();
				const from = Number(query.get('cursor') ?? 0);
				const page = keys.slice(from, from + pageSize);
				return reply(200, {
					records: page.map((k) => ({
						uri: `at://did:plc:me/${COLLECTION}/${k}`,
						value: records.get(k)
					})),
					...(from + pageSize < keys.length ? { cursor: String(from + pageSize) } : {})
				});
			}
			if (url.startsWith('/xrpc/com.atproto.repo.createRecord')) {
				const key = `3lbtid${String(++made).padStart(7, '0')}`;
				records.set(key, body.record);
				return reply(200, { uri: `at://did:plc:me/${COLLECTION}/${key}`, cid: 'c' });
			}
			if (url.startsWith('/xrpc/com.atproto.repo.deleteRecord')) {
				records.delete(body.rkey);
				return reply(200, {});
			}
			return reply(500, {});
		}
	};
	return { session, calls, records };
}

const AT = Date.parse('2026-12-20T10:00:00Z');

describe('the opt-out records', () => {
	it('read as in when there are none, and out since the oldest when there are', async () => {
		expect(await readOptout(server().session, 'did:plc:me')).toEqual({ out: false, since: null });
		const there = server({ b: optoutRecord(AT + 60_000), a: optoutRecord(AT) });
		expect(await readOptout(there.session, 'did:plc:me')).toEqual({ out: true, since: AT });
	});

	it('are made in their own repo, with a key their server gives', async () => {
		const s = server();
		await optOut(s.session, 'did:plc:me', AT);
		const made = s.calls.find((c) => c.url.includes('createRecord'))!;
		expect(made.body).toEqual({
			repo: 'did:plc:me',
			collection: COLLECTION,
			record: { $type: COLLECTION, createdAt: '2026-12-20T10:00:00.000Z' }
		});
		expect(s.records.size).toBe(1);
	});

	it('are not made twice', async () => {
		const s = server({ a: optoutRecord(AT) });
		await optOut(s.session, 'did:plc:me');
		expect(s.records.size).toBe(1);
		expect(s.calls.some((c) => c.url.includes('createRecord'))).toBe(false);
	});

	it('are all deleted to opt back in, over more than one page', async () => {
		const s = server({ a: optoutRecord(AT), b: optoutRecord(AT), c: optoutRecord(AT) }, 2);
		await optIn(s.session, 'did:plc:me');
		expect(s.records.size).toBe(0);
		const deleted = s.calls.filter((c) => c.url.includes('deleteRecord')).map((c) => c.body);
		expect(deleted).toContainEqual({ repo: 'did:plc:me', collection: COLLECTION, rkey: 'a' });
		expect(deleted).toHaveLength(3);
	});

	it('get a new key each time someone opts out again', async () => {
		const s = server();
		await optOut(s.session, 'did:plc:me');
		await optIn(s.session, 'did:plc:me');
		await optOut(s.session, 'did:plc:me');
		const keys = s.calls
			.filter((c) => c.url.includes('deleteRecord'))
			.map((c) => c.body?.rkey)
			.concat([...s.records.keys()]);
		expect(new Set(keys).size).toBe(2);
	});

	it('pass on a refusal', async () => {
		const session: Fetcher = {
			fetchHandler: async () =>
				new Response(JSON.stringify({ error: 'ScopeMissingError', message: 'no' }), {
					status: 403
				})
		};
		await expect(optOut(session, 'did:plc:me')).rejects.toMatchObject({ status: 403 });
		await expect(readOptout(session, 'did:plc:me')).rejects.toMatchObject({ status: 403 });
	});
});
