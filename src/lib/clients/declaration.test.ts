import { describe, expect, it } from 'vitest';
import { DECLARATION } from '#lib/atproto/config.ts';
import { XrpcError, type Fetcher } from '#lib/atproto/xrpc.ts';
import {
	blueskyEntry,
	declares,
	describeEntry,
	publishBlueskyClient,
	readDeclaration,
	splits,
	withBlueskyClient
} from './declaration.ts';
import { clientFromWaypoint, parsePreferredClients } from './preferred-clients.ts';

const DID = 'did:plc:me';
const NOW = Date.parse('2026-12-20T12:00:00Z');
const BLACKSKY = clientFromWaypoint('blacksky')!;
const MU = clientFromWaypoint('mu')!;
const PDSLS = { url: 'https://pdsls.dev', name: 'PDSls' };

/** A server that keeps one declaration, and can be told someone else wrote it first. */
function server(start: { value: Record<string, unknown>; cid: string } | null) {
	let kept = start;
	let version = 0;
	const puts: Record<string, unknown>[] = [];
	let beatenOnce = false;
	const session: Fetcher = {
		async fetchHandler(url, init) {
			const reply = (status: number, body: unknown) =>
				new Response(JSON.stringify(body), { status });
			if (url.startsWith('/xrpc/com.atproto.repo.getRecord')) {
				return kept
					? reply(200, { uri: `at://${DID}/${DECLARATION}/self`, ...kept })
					: reply(400, { error: 'RecordNotFound', message: 'Could not locate record' });
			}
			if (url.startsWith('/xrpc/com.atproto.repo.putRecord')) {
				const body = JSON.parse(String(init?.body));
				puts.push(body);
				if (body.swapRecord !== undefined && body.swapRecord !== kept?.cid) {
					return reply(400, { error: 'InvalidSwap', message: 'changed' });
				}
				if (!beatenOnce && api.beatOnce) {
					// Another app writes just before this does.
					beatenOnce = true;
					kept = { value: { ...kept?.value, theirs: true }, cid: `bafy${++version}x` };
					return reply(400, { error: 'InvalidSwap', message: 'changed' });
				}
				kept = { value: body.record, cid: `bafy${++version}` };
				return reply(200, { uri: `at://${DID}/${DECLARATION}/self`, cid: kept.cid });
			}
			return reply(404, { error: 'MethodNotImplemented' });
		}
	};
	const api = { session, puts, beatOnce: false, kept: () => kept };
	return api;
}

describe('withBlueskyClient', () => {
	it('starts a declaration when there is none', () => {
		expect(withBlueskyClient(null, BLACKSKY, NOW)).toEqual({
			$type: DECLARATION,
			preferences: [{ category: 'bluesky-social', client: BLACKSKY }],
			updatedAt: '2026-12-20T12:00:00.000Z'
		});
	});

	it('replaces only what it said for Bluesky, phones and computers too, in its place', () => {
		const raw = {
			$type: DECLARATION,
			preferences: [
				{ category: 'atproto-explorer', client: PDSLS },
				{ category: 'bluesky-social', client: MU, mobile: BLACKSKY },
				{ category: 'org.example.thing', client: { url: 'https://thing.example' }, extra: 1 },
				{ category: 'bluesky-social', client: MU }
			],
			somethingNew: 'kept'
		};
		const out = withBlueskyClient(raw, BLACKSKY, NOW);
		expect(out.preferences).toEqual([
			{ category: 'atproto-explorer', client: PDSLS },
			{ category: 'bluesky-social', client: BLACKSKY },
			{ category: 'org.example.thing', client: { url: 'https://thing.example' }, extra: 1 }
		]);
		expect(out.somethingNew).toBe('kept');
		expect(parsePreferredClients(out)).not.toBeNull();
	});

	it('stays within the lexicon’s 32 entries', () => {
		const many = Array.from({ length: 32 }, (_, i) => ({
			category: `org.example.k${i}`,
			client: { url: 'https://x.example' }
		}));
		const out = withBlueskyClient({ preferences: many }, BLACKSKY, NOW);
		expect((out.preferences as unknown[]).length).toBe(32);
		expect(blueskyEntry(parsePreferredClients(out))?.client).toEqual(BLACKSKY);
	});
});

describe('reading what was declared', () => {
	const record = parsePreferredClients({
		$type: DECLARATION,
		preferences: [{ category: 'bluesky-social', client: BLACKSKY, desktop: MU }]
	});

	it('finds the entry for Bluesky links, and whether it splits by device', () => {
		expect(blueskyEntry(record)?.client).toEqual(BLACKSKY);
		expect(splits(blueskyEntry(record))).toBe(true);
		expect(declares(record, 'blacksky')).toBe(false);
		expect(declares(parsePreferredClients(withBlueskyClient(null, BLACKSKY)), 'blacksky')).toBe(
			true
		);
		expect(blueskyEntry(null)).toBeNull();
	});

	it('reads nothing there as nothing declared', async () => {
		expect(await readDeclaration(server(null).session, DID)).toEqual({
			record: null,
			raw: null,
			cid: null
		});
	});

	it('reads a declaration and its version', async () => {
		const { session } = server({ value: withBlueskyClient(null, MU, NOW), cid: 'bafy0' });
		const read = await readDeclaration(session, DID);
		expect(read.cid).toBe('bafy0');
		expect(blueskyEntry(read.record)?.client?.waypoint).toBe('mu');
	});
});

describe('publishBlueskyClient', () => {
	it('makes the record when there is none, without a version to swap', async () => {
		const api = server(null);
		const out = await publishBlueskyClient(api.session, DID, BLACKSKY, NOW);
		expect(api.puts).toHaveLength(1);
		expect(api.puts[0]).not.toHaveProperty('swapRecord');
		expect(api.puts[0]).toMatchObject({ repo: DID, collection: DECLARATION, rkey: 'self' });
		expect(declares(out.record, 'blacksky')).toBe(true);
	});

	it('keeps the rest of what is there, and swaps against the version read', async () => {
		const api = server({
			value: { $type: DECLARATION, preferences: [{ category: 'atproto-explorer', client: PDSLS }] },
			cid: 'bafy0'
		});
		await publishBlueskyClient(api.session, DID, MU, NOW);
		expect(api.puts[0].swapRecord).toBe('bafy0');
		expect((api.kept()?.value.preferences as unknown[]).length).toBe(2);
	});

	it('reads again and tries once more when someone wrote first', async () => {
		const api = server({ value: withBlueskyClient(null, MU, NOW), cid: 'bafy0' });
		api.beatOnce = true;
		await publishBlueskyClient(api.session, DID, BLACKSKY, NOW);
		expect(api.puts).toHaveLength(2);
		// What the other app wrote is kept.
		expect(api.kept()?.value.theirs).toBe(true);
		expect(declares(parsePreferredClients(api.kept()?.value), 'blacksky')).toBe(true);
	});

	it('passes on a refusal', async () => {
		const session: Fetcher = {
			async fetchHandler(url) {
				if (url.includes('getRecord'))
					return new Response(JSON.stringify({ error: 'RecordNotFound' }), { status: 400 });
				return new Response(JSON.stringify({ error: 'ScopeMissingError', message: 'no' }), {
					status: 403
				});
			}
		};
		await expect(publishBlueskyClient(session, DID, MU, NOW)).rejects.toBeInstanceOf(XrpcError);
	});
});

describe('describeEntry', () => {
	it('says what was declared, device by device', () => {
		expect(describeEntry({ category: 'bluesky-social', client: BLACKSKY })).toBe('Blacksky');
		expect(describeEntry({ category: 'bluesky-social', client: MU, mobile: BLACKSKY })).toBe(
			'Mu, with Blacksky on phones and tablets'
		);
		expect(describeEntry({ category: 'bluesky-social', mobile: BLACKSKY, desktop: MU })).toBe(
			'Blacksky on phones and tablets and Mu on computers'
		);
	});
});
