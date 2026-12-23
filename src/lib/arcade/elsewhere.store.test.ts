import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The store that reads members' scores at games made elsewhere
 * (./elsewhere.svelte.ts), against a pretend relay and pretend servers.
 * Checks whose scores it reads and shows, and that nobody is asked about a
 * member but plc.directory and the member's own server.
 */

const plc = (name: string) => `did:plc:${name.padEnd(24, 'a')}`;
const ME = plc('me');
const ADA = plc('ada');
const BO = plc('bo');
const STRANGER = plc('stranger');
const MEMBERS = new Set([ME, ADA, BO]);

const fake = vi.hoisted(() => ({
	holders: [] as string[],
	relayDown: false,
	/** Each account's times, in milliseconds. */
	times: new Map<string, number[]>(),
	down: new Set<string>(),
	urls: [] as URL[],
	sight: new Map<string, 'block' | 'wait'>(),
	watched: [] as string[],
	group: { roster: null as ReadonlySet<string> | null, membersFailed: false }
}));

vi.mock('#lib/atproto/group.svelte.ts', () => ({ group: fake.group }));
vi.mock('#lib/atproto/names.svelte.ts', () => ({ nameOf: (did: string) => did.slice(8, 11) }));
vi.mock('#lib/blocks/hidden.svelte.ts', () => ({
	hidden: {
		sight: (did: string) => fake.sight.get(did) ?? null,
		watch: (dids: string[]) => fake.watched.push(...dids)
	}
}));

const pdsOf = (did: string) => `https://pds-${did.slice(8, 11)}.test`;

async function serve(input: string | URL | Request): Promise<Response> {
	const url = new URL(String(input));
	fake.urls.push(url);
	if (url.pathname === '/xrpc/com.atproto.sync.listReposByCollection') {
		if (fake.relayDown) return new Response(null, { status: 503 });
		return Response.json({ repos: fake.holders.map((did) => ({ did })) });
	}
	if (url.host === 'plc.directory') {
		const did = decodeURIComponent(url.pathname.slice(1));
		return Response.json({
			service: [
				{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: pdsOf(did) }
			]
		});
	}
	const did = url.searchParams.get('repo')!;
	if (fake.down.has(did)) return new Response(null, { status: 500 });
	return Response.json({
		records: (fake.times.get(did) ?? []).map((timeMs) => ({
			uri: `at://${did}/wtf.cee.cube.score/desktop-good-${timeMs}`,
			value: {
				$type: 'wtf.cee.cube.score',
				ending: 'good',
				deviceType: 'desktop',
				timeMs,
				createdAt: '2026-12-23T00:00:00Z'
			}
		}))
	});
}

beforeEach(() => {
	fake.holders = [ADA, BO, STRANGER];
	fake.relayDown = false;
	fake.times = new Map([
		[ADA, [500_000, 400_000]],
		[BO, [600_000]],
		[STRANGER, [1_000]]
	]);
	fake.down.clear();
	fake.urls = [];
	fake.sight.clear();
	fake.watched = [];
	Object.assign(fake.group, { roster: MEMBERS, membersFailed: false });
	vi.stubGlobal('fetch', serve);
	vi.resetModules();
});

afterEach(() => vi.unstubAllGlobals());

const load = async () => (await import('./elsewhere.svelte.ts')).elsewhere;
type Store = Awaited<ReturnType<typeof load>>;
const who = (store: Store) => store.scores('cube').map((s) => `${s.by.name} ${s.value}`);

describe('elsewhere', () => {
	it('reads the scores of the members who have any, and nobody else’s', async () => {
		const store = await load();
		expect(store.status('cube')).toBe('reading');
		store.open(ME, MEMBERS);
		await vi.waitFor(() => expect(store.status('cube')).toBe('read'));
		expect(who(store).sort()).toEqual(['ada 400000', 'ada 500000', 'boa 600000']);
		expect(fake.urls.some((url) => url.href.includes(STRANGER))).toBe(false);
	});

	it('tells the relay nothing of who the members are', async () => {
		const store = await load();
		store.open(ME, MEMBERS);
		await vi.waitFor(() => expect(store.status('cube')).toBe('read'));
		const about = fake.urls.filter((url) =>
			[...MEMBERS].some((did) => decodeURIComponent(url.href).includes(did))
		);
		expect(new Set(about.map((url) => url.origin))).toEqual(
			new Set(['https://plc.directory', pdsOf(ME), pdsOf(ADA), pdsOf(BO)])
		);
	});

	it('has the member’s own score before the relay has heard of it', async () => {
		fake.times.set(ME, [300_000]);
		const store = await load();
		store.open(ME, MEMBERS);
		await vi.waitFor(() => expect(store.status('cube')).toBe('read'));
		expect(who(store)).toContain('mea 300000');
	});

	it('leaves out someone a block hides, and waits to hear of one', async () => {
		fake.sight.set(BO, 'wait');
		const store = await load();
		store.open(ME, MEMBERS);
		await vi.waitFor(() => expect(who(store)).toHaveLength(2));
		expect(store.status('cube')).toBe('reading');
		expect(fake.watched).toContain(BO);
		fake.sight.set(BO, 'block');
		expect(store.status('cube')).toBe('read');
		expect(who(store).join()).not.toContain('boa');
	});

	it('says how many could not be read, and keeps what they had', async () => {
		const store = await load();
		store.open(ME, MEMBERS);
		await vi.waitFor(() => expect(store.status('cube')).toBe('read'));
		fake.down.add(BO);
		await store.read();
		expect(store.missed('cube')).toBe(1);
		expect(who(store)).toContain('boa 600000');
	});

	it('keeps what it had when the relays are down, and says so', async () => {
		const store = await load();
		store.open(ME, MEMBERS);
		await vi.waitFor(() => expect(store.status('cube')).toBe('read'));
		fake.relayDown = true;
		await store.read();
		expect(store.status('cube')).toBe('failed');
		expect(who(store)).toHaveLength(3);
	});

	it('can be gone by once all are read, and still after a later reading fails', async () => {
		const store = await load();
		store.open(ME, MEMBERS);
		expect(store.sure('cube')).toBe(false);
		await vi.waitFor(() => expect(store.status('cube')).toBe('read'));
		expect(store.sure('cube')).toBe(true);
		fake.relayDown = true;
		await store.read();
		expect(store.sure('cube')).toBe(true);
	});

	it('cannot be gone by when the relays never answered, though the member’s own score is read', async () => {
		fake.relayDown = true;
		fake.times.set(ME, [300_000]);
		const store = await load();
		store.open(ME, MEMBERS);
		await vi.waitFor(() => expect(store.status('cube')).toBe('failed'));
		expect(who(store)).toEqual(['mea 300000']);
		expect(store.sure('cube')).toBe(false);
		expect(store.boards).toEqual([]);
	});

	it('cannot be gone by while it waits to hear whether a block hides someone', async () => {
		fake.sight.set(ADA, 'wait');
		const store = await load();
		store.open(ME, MEMBERS);
		await vi.waitFor(() => expect(fake.watched.length).toBeGreaterThan(0));
		expect(store.status('cube')).toBe('reading');
		expect(store.sure('cube')).toBe(false);
	});

	it('has every board for the standings, once all are read', async () => {
		const store = await load();
		expect(store.all).toBe('reading');
		store.open(ME, MEMBERS);
		await vi.waitFor(() => expect(store.all).toBe('read'));
		const boards = store.boards.map(({ scores }) => scores.map(({ by }) => by.name).sort());
		expect(boards).toEqual([['ada', 'ada', 'boa'], []]);
	});

	it('reads nothing until it knows who is signed in and who the members are', async () => {
		const store = await load();
		store.open(undefined, MEMBERS);
		store.open(ME, null);
		expect(fake.urls).toEqual([]);
		expect(store.all).toBe('reading');
	});

	it('says it failed when the list of members did not load', async () => {
		Object.assign(fake.group, { roster: null, membersFailed: true });
		const store = await load();
		expect(store.status('cube')).toBe('failed');
		expect(store.all).toBe('failed');
	});

	it('forgets one member’s when another signs in', async () => {
		const store = await load();
		store.open(ME, MEMBERS);
		await vi.waitFor(() => expect(store.status('cube')).toBe('read'));
		fake.holders = [];
		store.open(ADA, new Set([ADA]));
		expect(who(store)).toEqual([]);
		await vi.waitFor(() => expect(store.status('cube')).toBe('read'));
		expect(who(store)).toHaveLength(2);
	});
});
