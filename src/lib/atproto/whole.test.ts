import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GROUP, LABEL, SCOPE, SCOPES, WHOLE_METHOD } from './config.ts';
import { asksFor, grantsReadingWhole } from './scope.ts';
import { CLOSED_ROOMS, ROOMS } from '#lib/rooms.ts';
import { XrpcError } from './xrpc.ts';

/** The host, as src/lib/atproto/host.ts asks it: a list of records for each kind, a few to a page. */
const host = vi.hoisted(() => ({
	lists: {} as Record<string, unknown[]>,
	asked: [] as Record<string, unknown>[],
	refuse: null as Error | null,
	refuseOlder: false
}));
vi.mock('./host.ts', () => ({
	asPerson: async (_: unknown, nsid: string, { query }: { query: Record<string, string> }) => {
		host.asked.push({ nsid, ...query });
		if (host.refuse) throw host.refuse;
		if (host.refuseOlder && query.cursor) throw new Error('no answer');
		const list = host.lists[query.collection] ?? [];
		const from = Number(query.cursor ?? 0);
		const next = from + 2;
		return {
			records: list.slice(from, next),
			...(next < list.length ? { cursor: String(next) } : {})
		};
	}
}));

const { listedRecord, NEEDS, readWhole } = await import('./whole.ts');

const SPACE = `at:space/${GROUP.did}/net.simcluster.rooms/self`;
const NOTE = 'net.simcluster.test';
const OTHER = 'net.simcluster.other';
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
/** Each hand-over: the keys of the records in it, and the kinds with more to come. */
let got: { keys: string[]; short: string[] }[] = [];
const go = (scope?: string, signal = new AbortController().signal, kinds = [NOTE]) =>
	readWhole(session(scope), SPACE, kinds, signal, (records, short) =>
		got.push({ keys: records.map(({ rkey }) => rkey), short: [...short] })
	);

beforeEach(() => {
	host.lists = {};
	host.asked = [];
	host.refuse = null;
	host.refuseOlder = false;
	got = [];
});

describe('readWhole', () => {
	it('reads every page of each kind, and the group’s labels without being told to', async () => {
		host.lists[NOTE] = ['a', 'b', 'c', 'd', 'e'].map((rkey) => listed(rkey));
		host.lists[LABEL] = [listed('l', { val: 'x' }, LABEL)];
		await go();
		expect(got.flatMap(({ keys }) => keys).sort()).toEqual(['a', 'b', 'c', 'd', 'e', 'l']);
		expect(host.asked.filter(({ collection }) => collection === NOTE)).toHaveLength(3);
		expect(host.asked[0]).toMatchObject({ nsid: WHOLE_METHOD, group: GROUP.did, space: SPACE });
	});

	it('hands over the newest page of every kind together, and then each older page as it comes', async () => {
		host.lists[NOTE] = ['a', 'b', 'c', 'd', 'e'].map((rkey) => listed(rkey));
		host.lists[OTHER] = [listed('x', {}, OTHER)];
		await go(undefined, undefined, [NOTE, OTHER]);
		expect(got).toEqual([
			{ keys: ['a', 'b', 'x'], short: [NOTE] },
			{ keys: ['c', 'd'], short: [NOTE] },
			{ keys: ['e'], short: [] }
		]);
	});

	it('hands over nothing before it has all of the group’s labels, so nothing hidden shows', async () => {
		host.lists[NOTE] = [listed('a')];
		host.lists[LABEL] = ['l', 'm', 'n', 'o', 'p'].map((rkey) => listed(rkey, {}, LABEL));
		await go();
		expect(got).toEqual([{ keys: ['l', 'm', 'n', 'o', 'p', 'a'], short: [] }]);
	});

	it('asks for nothing when the sign-in is from before the permission', async () => {
		await go(SCOPES.join(' '));
		expect(got).toEqual([]);
		expect(host.asked).toEqual([]);
	});

	it('fails when the newest can’t be read, with nothing handed over', async () => {
		host.refuse = new XrpcError(WHOLE_METHOD, 501, 'MethodNotImplemented', '');
		await expect(go()).rejects.toThrow();
		expect(got).toEqual([]);
	});

	it('fails when an older page can’t be read, and that kind is still said to be short', async () => {
		host.lists[NOTE] = ['a', 'b', 'c'].map((rkey) => listed(rkey));
		host.refuseOlder = true;
		await expect(go()).rejects.toThrow();
		expect(got).toEqual([{ keys: ['a', 'b'], short: [NOTE] }]);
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

describe('NEEDS', () => {
	it('says what each room that keeps what people do has to have all of', () => {
		const keeping = [...ROOMS, ...CLOSED_ROOMS].filter((room) => room.keeps).map(({ id }) => id);
		expect(Object.keys(NEEDS).sort()).toEqual(keeping.sort());
	});
});

describe('the permission', () => {
	it('is asked for at every sign-in, and a sign-in from before it is not sent back', () => {
		expect(grantsReadingWhole(SCOPE)).toBe(true);
		expect(grantsReadingWhole(SCOPES.join(' '))).toBe(false);
		expect(asksFor(SCOPES.join(' '), SCOPES)).toBe(true);
	});
});
