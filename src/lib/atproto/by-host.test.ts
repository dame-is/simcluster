import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cidForRawBytes } from '@atproto/lex-data';
import { GROUP, HOST_BLOB_METHOD, LABEL, SCOPE, SCOPES, WHOLE_METHOD } from './config.ts';
import { SpaceCopy, type Copied } from './copy.ts';
import { XrpcError } from './xrpc.ts';

const SPACE = `at:space/${GROUP.did}/net.simcluster.rooms/self` as const;
const NOTE = 'net.simcluster.test';
const ADA = 'did:plc:ada';
const BO = 'did:plc:bo';

/**
 * The group's host, as src/lib/atproto/host.ts asks it: everything in the
 * space in one list, newest first, where a record that is changed goes back
 * to the top and one that is deleted is simply gone.
 */
const host = vi.hoisted(() => ({
	list: [] as { uri: string; cid: string; value: unknown; kind: string; seq: number }[],
	seq: 0,
	asked: [] as Record<string, unknown>[],
	refuse: null as Error | null,
	blob: { bytes: new Uint8Array(), type: 'image/png' } as {
		bytes: Uint8Array<ArrayBuffer>;
		type: string;
	}
}));
vi.mock('./host.ts', () => ({
	asPerson: async (_: unknown, nsid: string, { query }: { query: Record<string, unknown> }) => {
		host.asked.push({ nsid, ...query });
		if (host.refuse) throw host.refuse;
		const { collection, cursor, limit } = query;
		const list = host.list.filter(
			({ kind, seq }) => (!collection || kind === collection) && (!cursor || seq < Number(cursor))
		);
		const page = list.slice(0, Number(limit));
		return {
			records: page.map(({ uri, cid, value }) => ({ uri, cid, value })),
			...(page.length < list.length ? { cursor: String(page.at(-1)!.seq) } : {})
		};
	},
	blobAsPerson: async (_: unknown, nsid: string, query: Record<string, string>) => {
		host.asked.push({ nsid, ...query });
		return host.blob;
	}
}));

vi.mock('./saved.ts', async (real) => ({
	...(await real<typeof import('./saved.ts')>()),
	readRepos: async () => ({ repos: [], whole: false }),
	writeRepos: vi.fn(async () => true),
	dropSpace: vi.fn(async () => undefined)
}));

const { HostSpace, WHOLE_EVERY_MS } = await import('./by-host.ts');
const { dropSpace, writeRepos } = await import('./saved.ts');

/** Write a record, or change one: either way it is at the top of the list after. */
function put(repo: string, rkey: string, text: string, kind = NOTE) {
	const uri = `${SPACE}/${repo}/${kind}/${rkey}`;
	host.list = [
		{ uri, cid: `cid-${++host.seq}`, value: { text }, kind, seq: host.seq },
		...host.list.filter((rec) => rec.uri !== uri)
	];
}
const remove = (repo: string, rkey: string) =>
	(host.list = host.list.filter(({ uri }) => uri !== `${SPACE}/${repo}/${NOTE}/${rkey}`));

const session = (scope = SCOPE) =>
	({ did: 'did:plc:me', getTokenInfo: async () => ({ scope }) }) as never;

function open(scope?: string) {
	const space = new HostSpace(session(scope), SPACE, [NOTE]);
	const copy = new SpaceCopy(space, {
		space: SPACE,
		did: 'did:plc:me',
		name: 'Test',
		changed: () => {}
	});
	return { space, copy };
}
const texts = (recs: Map<string, Copied>) =>
	[...recs.values()].map(({ value }) => (value as { text: string }).text).sort();

beforeEach(() => {
	vi.useFakeTimers({ now: Date.parse('2026-12-22T12:00:00Z') });
	vi.spyOn(console, 'info').mockImplementation(() => {});
	host.list = [];
	host.asked = [];
	host.refuse = null;
	return () => {
		vi.useRealTimers();
		vi.restoreAllMocks();
	};
});

describe('HostSpace', () => {
	it('reads the space whole, and after that only what is new or changed', async () => {
		for (let i = 0; i < 130; i++) put(ADA, `a${i}`, `line ${i}`);
		put(BO, 'b', 'from Bo');
		put(GROUP.did, 'l', 'a label', LABEL);
		const { copy } = open();
		await copy.round();
		expect(copy.recs.size).toBe(132);

		host.asked = [];
		await copy.round();
		expect(host.asked).toHaveLength(1);
		expect(host.asked[0]).toMatchObject({ nsid: WHOLE_METHOD, group: GROUP.did, space: SPACE });

		put(BO, 'b', 'changed');
		put(ADA, 'new', 'new from Ada');
		await copy.round();
		expect(texts(copy.recs)).toEqual(expect.arrayContaining(['changed', 'new from Ada']));
		expect(texts(copy.recs)).not.toContain('from Bo');
		expect(copy.recs.size).toBe(133);
	});

	it('reads on past a page when more than a page is new', async () => {
		put(ADA, 'old', 'old');
		const { copy } = open();
		await copy.round();
		for (let i = 0; i < 50; i++) put(BO, `b${i}`, `line ${i}`);
		await copy.round();
		expect(copy.recs.size).toBe(51);
	});

	it('does not read down through kinds of record it has no use for again and again', async () => {
		put(ADA, 'a', 'a');
		const { copy } = open();
		await copy.round();
		for (let i = 0; i < 100; i++) put(BO, `x${i}`, 'x', 'com.example.other');
		await copy.round();
		host.asked = [];
		await copy.round();
		expect(host.asked).toHaveLength(1);
		expect(texts(copy.recs)).toEqual(['a']);
	});

	it('finds what has been deleted when it next reads all of it, and a repo with nothing left', async () => {
		put(ADA, 'a', 'stays');
		put(ADA, 'b', 'goes');
		put(BO, 'c', 'all Bo had');
		const { copy } = open();
		await copy.round();
		remove(ADA, 'b');
		remove(BO, 'c');
		await copy.round();
		expect(copy.recs.size).toBe(3);
		vi.advanceTimersByTime(WHOLE_EVERY_MS);
		await copy.round();
		expect(texts(copy.recs)).toEqual(['stays']);
		expect(copy.revOf(BO)).toBeNull();
	});

	it('counts a repo as asked for only when all of it was, so what was saved since stands until then', async () => {
		put(GROUP.did, 'a', 'a label', LABEL);
		const { copy } = open();
		await copy.round();
		vi.advanceTimersByTime(1000);
		const saved = performance.now();
		put(GROUP.did, 'b', 'another', LABEL);
		await copy.round();
		expect(texts(copy.recs)).toEqual(['a label', 'another']);
		expect(copy.askedAt(GROUP.did)).toBeLessThan(saved);

		// Nothing has changed since, and it has the last word on that repo all the same.
		vi.advanceTimersByTime(WHOLE_EVERY_MS);
		await copy.round();
		expect(copy.askedAt(GROUP.did)).toBeGreaterThan(saved);
	});

	it('keeps none of it in the browser, and lets go of what was kept before', async () => {
		put(ADA, 'a', 'a');
		const { copy } = open();
		await copy.round();
		await copy.keep();
		expect(dropSpace).toHaveBeenCalledWith('did:plc:me', SPACE);
		expect(writeRepos).not.toHaveBeenCalled();
	});

	it('says the sign-in is what is missing when it may not ask, and the space when there is none', async () => {
		await expect(open(SCOPES.join(' ')).copy.round()).rejects.toMatchObject({
			error: 'ScopeMissing'
		});
		host.refuse = new XrpcError(WHOLE_METHOD, 404, 'NotFound', 'no such space');
		await expect(open().copy.round()).rejects.toMatchObject({ error: 'SpaceNotFound' });
		host.refuse = new XrpcError(WHOLE_METHOD, 403, 'NotAuthorized', 'not a member');
		await expect(open().copy.round()).rejects.toMatchObject({ error: 'NotAuthorized' });
	});

	it('fetches a picture from the host, and takes it only if it is the one asked for', async () => {
		const bytes = new Uint8Array([1, 2, 3]);
		const cid = String(await cidForRawBytes(bytes));
		host.blob = { bytes, type: 'image/png' };
		const { space } = open();
		expect(await space.getBlob({ repo: ADA, cid })).toEqual({ body: bytes, encoding: 'image/png' });
		expect(host.asked.at(-1)).toEqual({
			nsid: HOST_BLOB_METHOD,
			group: GROUP.did,
			space: SPACE,
			repo: ADA,
			cid
		});
		host.blob = { bytes: new Uint8Array([9]), type: 'image/png' };
		await expect(space.getBlob({ repo: ADA, cid })).rejects.toThrow('not what was asked for');
	});
});
