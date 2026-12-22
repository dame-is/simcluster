import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GROUP, LABEL, SCOPE, SCOPES, WHOLE_METHOD } from './config.ts';
import { asksFor, grantsReadingWhole } from './scope.ts';
import { XrpcError } from './xrpc.ts';

/** The host, as src/lib/atproto/host.ts asks it: a list of records for each kind, a few to a page. */
const host = vi.hoisted(() => ({
	lists: {} as Record<string, unknown[]>,
	asked: [] as Record<string, unknown>[],
	refuse: null as Error | null
}));
vi.mock('./host.ts', () => ({
	asPerson: async (_: unknown, nsid: string, { query }: { query: Record<string, string> }) => {
		host.asked.push({ nsid, ...query });
		if (host.refuse) throw host.refuse;
		const list = host.lists[query.collection] ?? [];
		const from = Number(query.cursor ?? 0);
		const next = from + 2;
		return {
			records: list.slice(from, next),
			...(next < list.length ? { cursor: String(next) } : {})
		};
	}
}));

const { listedRecord, readWhole } = await import('./whole.ts');

const SPACE = `at:space/${GROUP.did}/net.simcluster.rooms/self`;
const NOTE = 'net.simcluster.test';
const CID = 'bafyreidfayvfuwqa7qlnopdjiqrxzs6blmoeu4rujcjtnci5beludirz2a';
const listed = (rkey: string, value: unknown = { text: rkey }, collection = NOTE) => ({
	uri: `${SPACE}/did:plc:ada/${collection}/${rkey}`,
	cid: CID,
	repo: 'did:plc:ada',
	value,
	createdAt: '2026-12-22T00:00:00Z'
});
const session = (scope = SCOPE) =>
	({ did: 'did:plc:me', getTokenInfo: async () => ({ scope }) }) as never;
const go = (scope?: string, signal = new AbortController().signal) =>
	readWhole(session(scope), SPACE, [NOTE], signal);

beforeEach(() => {
	host.lists = {};
	host.asked = [];
	host.refuse = null;
});

describe('readWhole', () => {
	it('reads every page of each kind, and the group’s labels without being told to', async () => {
		host.lists[NOTE] = ['a', 'b', 'c', 'd', 'e'].map((rkey) => listed(rkey));
		host.lists[LABEL] = [listed('l', { val: 'x' }, LABEL)];
		const found = await go();
		expect(found?.map(({ rkey }) => rkey)).toEqual(['a', 'b', 'c', 'd', 'e', 'l']);
		expect(host.asked.filter(({ collection }) => collection === NOTE)).toHaveLength(3);
		expect(host.asked[0]).toMatchObject({ nsid: WHOLE_METHOD, group: GROUP.did, space: SPACE });
	});

	it('asks for nothing when the sign-in is from before the permission', async () => {
		expect(await go(SCOPES.join(' '))).toBeNull();
		expect(host.asked).toEqual([]);
	});

	it('fails when any of it can’t be read, rather than leaving some of it out', async () => {
		host.refuse = new XrpcError(WHOLE_METHOD, 501, 'MethodNotImplemented', '');
		await expect(go()).rejects.toThrow();
	});

	it('asks for no more once it is stopped', async () => {
		await expect(go(undefined, AbortSignal.abort())).rejects.toThrow();
		expect(host.asked).toEqual([]);
	});
});

describe('listedRecord', () => {
	it('takes a record’s address apart, and reads links in it as links', () => {
		const blob = { $type: 'blob', ref: { $link: CID }, mimeType: 'image/png', size: 3 };
		const rec = listedRecord(listed('a', { blob }), SPACE)!;
		expect(rec).toMatchObject({ repo: 'did:plc:ada', collection: NOTE, rkey: 'a', cid: CID });
		expect(String((rec.value as { blob: { ref: unknown } }).blob.ref)).toBe(CID);
	});

	it('leaves out anything that is not a record of this space', () => {
		const other = listed('a');
		expect(listedRecord({ ...other, uri: other.uri.replace('rooms', 'other') }, SPACE)).toBeNull();
		expect(listedRecord({ ...other, uri: `${other.uri}/more` }, SPACE)).toBeNull();
		expect(listedRecord({ ...other, uri: `${SPACE}/ada/${NOTE}/a` }, SPACE)).toBeNull();
		expect(listedRecord({ ...other, cid: 7 }, SPACE)).toBeNull();
		expect(listedRecord({ ...other, value: 'text' }, SPACE)).toBeNull();
		expect(listedRecord(null, SPACE)).toBeNull();
	});
});

describe('the permission', () => {
	it('is asked for at every sign-in, and a sign-in from before it is not sent back', () => {
		expect(grantsReadingWhole(SCOPE)).toBe(true);
		expect(grantsReadingWhole(SCOPES.join(' '))).toBe(false);
		expect(asksFor(SCOPES.join(' '), SCOPES)).toBe(true);
	});
});
