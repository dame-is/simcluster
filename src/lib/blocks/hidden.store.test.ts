import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OAuthSession } from '@atproto/oauth-client-browser';

/**
 * The store that reads blocks and mutes (./hidden.svelte.ts), against
 * pretend servers: plc.directory, each account's own server, Bluesky's
 * public AppView for lists, and the member's server passing mute reads on.
 * Checks what it hides, and that it never asks Bluesky about anyone in the
 * rooms.
 */

/** A did:plc of the right shape, named. */
const plc = (name: string) => `did:plc:${name.padEnd(24, 'a')}`;
const ME = plc('me');
const ADA = plc('ada');
const BO = plc('bo');
const CY = plc('cy');
const CURATOR = plc('curator');
const list = (name: string) => `at://${CURATOR}/app.bsky.graph.list/${name}`;

const fake = vi.hoisted(() => ({
	account: {
		did: null as string | null,
		status: 'in',
		readingMutes: 'yes' as 'yes' | 'no' | 'unknown',
		cannotReadMutes: () => {}
	},
	settings: { mutes: 'hide' as 'hide' | 'show' },
	here: new Map<string, boolean>(),
	followedHere: new Map<string, boolean>(),
	/** Each repo's records, by collection, newest first. */
	repos: new Map<string, Map<string, unknown[]>>(),
	/** Who is on each list Bluesky knows of. */
	lists: new Map<string, string[]>(),
	mutes: [] as string[],
	muteLists: [] as string[],
	/** Accounts whose servers don't answer. */
	down: new Set<string>(),
	/** The commit each repo is at, for a server that says. */
	revs: new Map<string, string>(),
	/** Every address asked, signed out. */
	urls: [] as URL[],
	/** Every path asked through the member's own server, as them. */
	asMe: [] as { path: string; proxy: string | null }[]
}));

vi.mock('#lib/atproto/account.svelte.ts', () => ({ account: fake.account }));
vi.mock('#lib/settings/settings.svelte.ts', () => ({ settings: fake.settings }));
vi.mock('#lib/relations/relations.svelte.ts', () => ({
	relations: {
		blockedHere: (did: string) => fake.here.get(did),
		followedHere: (did: string) => fake.followedHere.get(did)
	}
}));

/** What the browser kept from the last visit (src/lib/atproto/saved.ts). */
const kept = vi.hoisted(() => new Map<string, unknown>());
vi.mock('#lib/atproto/saved.ts', () => ({
	readThing: async (did: string, name: string) =>
		structuredClone(kept.get(`${did} ${name}`)) ?? null,
	writeThing: async (did: string, name: string, value: unknown) =>
		void kept.set(`${did} ${name}`, structuredClone(value))
}));

const { hidden } = await import('./hidden.svelte.ts');

const pdsOf = (did: string) => `https://pds-${did.slice(8, 14)}.test`;

const json = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function pageOf<T>(items: T[], url: URL) {
	const limit = Number(url.searchParams.get('limit') ?? 50);
	const start = Number(url.searchParams.get('cursor') ?? 0);
	const end = start + limit;
	return { slice: items.slice(start, end), cursor: end < items.length ? String(end) : undefined };
}

async function serve(input: string | URL | Request): Promise<Response> {
	const url = new URL(String(input));
	fake.urls.push(url);
	if (url.host === 'plc.directory') {
		const did = decodeURIComponent(url.pathname.slice(1));
		return json({
			id: did,
			service: [
				{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: pdsOf(did) }
			]
		});
	}
	if (url.pathname === '/xrpc/com.atproto.repo.listRecords') {
		const repo = url.searchParams.get('repo')!;
		const collection = url.searchParams.get('collection')!;
		if (url.origin !== pdsOf(repo)) return json({ error: 'RepoNotFound' }, 400);
		if (fake.down.has(repo)) return json({ error: 'InternalServerError' }, 500);
		const { slice, cursor } = pageOf(fake.repos.get(repo)?.get(collection) ?? [], url);
		return json({
			records: slice.map((value, i) => ({
				uri: `at://${repo}/${collection}/${i}`,
				cid: 'b',
				value
			})),
			cursor
		});
	}
	if (url.pathname === '/xrpc/com.atproto.sync.getLatestCommit') {
		const rev = fake.revs.get(url.searchParams.get('did')!);
		return rev ? json({ cid: 'b', rev }) : json({ error: 'MethodNotImplemented' }, 501);
	}
	if (
		url.origin === 'https://public.api.bsky.app' &&
		url.pathname === '/xrpc/app.bsky.graph.getList'
	) {
		const members = fake.lists.get(url.searchParams.get('list')!);
		if (!members) return json({ error: 'InvalidRequest', message: 'List not found' }, 400);
		const { slice, cursor } = pageOf(members, url);
		return json({ items: slice.map((did) => ({ uri: 'at://x', subject: { did } })), cursor });
	}
	return json({ error: 'NotFound' }, 404);
}

const session = {
	did: ME,
	async fetchHandler(path: string, init?: RequestInit) {
		const proxy = new Headers(init?.headers).get('atproto-proxy');
		fake.asMe.push({ path, proxy });
		const url = new URL(path, pdsOf(ME));
		if (url.pathname === '/xrpc/app.bsky.graph.getMutes') {
			return json({ mutes: fake.mutes.map((did) => ({ did, handle: 'x.test' })) });
		}
		if (url.pathname === '/xrpc/app.bsky.graph.getListMutes') {
			return json({ lists: fake.muteLists.map((uri) => ({ uri, name: 'x' })) });
		}
		return json({ error: 'NotFound' }, 404);
	}
} as unknown as OAuthSession;

function blocks(by: string, ...subjects: string[]) {
	const repo = fake.repos.get(by) ?? new Map<string, unknown[]>();
	repo.set(
		'app.bsky.graph.block',
		subjects.map((subject) => ({ $type: 'app.bsky.graph.block', subject, createdAt: '' }))
	);
	fake.repos.set(by, repo);
}

function blocksWith(by: string, ...lists: string[]) {
	const repo = fake.repos.get(by) ?? new Map<string, unknown[]>();
	repo.set(
		'app.bsky.graph.listblock',
		lists.map((subject) => ({ $type: 'app.bsky.graph.listblock', subject, createdAt: '' }))
	);
	fake.repos.set(by, repo);
}

function follows(by: string, ...subjects: string[]) {
	const repo = fake.repos.get(by) ?? new Map<string, unknown[]>();
	repo.set(
		'app.bsky.graph.follow',
		subjects.map((subject) => ({ $type: 'app.bsky.graph.follow', subject, createdAt: '' }))
	);
	fake.repos.set(by, repo);
}

/** Let every read under way finish. */
async function settle() {
	for (let i = 0; i < 100; i++) await new Promise((done) => setTimeout(done, 0));
}

const WRITERS = [ADA, BO, CY];

beforeEach(() => {
	vi.stubGlobal('fetch', vi.fn(serve));
	fake.account.did = ME;
	fake.account.readingMutes = 'yes';
	fake.settings.mutes = 'hide';
	fake.here.clear();
	fake.followedHere.clear();
	fake.revs.clear();
	fake.repos.clear();
	fake.lists.clear();
	fake.mutes = [];
	fake.muteLists = [];
	fake.down.clear();
	fake.urls = [];
	fake.asMe = [];
	kept.clear();
});

afterEach(() => {
	hidden.keep(null, [], false);
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe('hidden', () => {
	it('keeps everyone out of sight until their blocks are read, then only who blocks either way', async () => {
		blocks(ME, BO);
		blocks(CY, plc('other'), ME);
		hidden.keep(session, WRITERS, false);
		expect(WRITERS.map((did) => hidden.sight(did))).toEqual(['wait', 'wait', 'wait']);
		expect(hidden.sight(ME)).toBeNull();

		await settle();
		expect(hidden.pending).toBe(0);
		expect(WRITERS.map((did) => hidden.sight(did))).toEqual([null, 'block', 'block']);
		expect(hidden.why(BO)).toBe('blocking');
		expect(hidden.why(CY)).toBe('blockedBy');
		expect(hidden.list).toEqual(
			expect.arrayContaining([
				{ did: BO, why: 'blocking' },
				{ did: CY, why: 'blockedBy' }
			])
		);
	});

	it('counts a block made with a moderation list, either way', async () => {
		fake.lists.set(list('mine'), [plc('x'), ADA]);
		fake.lists.set(list('theirs'), [plc('y'), ME]);
		blocksWith(ME, list('mine'));
		blocksWith(BO, list('theirs'));
		hidden.keep(session, WRITERS, false);
		await settle();
		expect(hidden.why(ADA)).toBe('blocking');
		expect(hidden.why(BO)).toBe('blockedBy');
		expect(hidden.why(CY)).toBeNull();
	});

	it('doesn’t count the member’s list block or list mute against someone they follow, as Bluesky doesn’t', async () => {
		fake.lists.set(list('mine'), [ADA, BO]);
		fake.lists.set(list('muted'), [CY, plc('dee')]);
		blocksWith(ME, list('mine'));
		fake.muteLists = [list('muted')];
		follows(ME, plc('x'), ADA, CY);
		hidden.keep(session, [...WRITERS, plc('dee')], true);
		await settle();
		expect(hidden.why(ADA)).toBeNull();
		expect(hidden.why(BO)).toBe('blocking');
		expect(hidden.why(CY)).toBeNull();
		expect(hidden.why(plc('dee'))).toBe('muted');
	});

	it('still counts a block or mute the member made directly, whoever they follow', async () => {
		blocks(ME, ADA);
		fake.mutes = [BO];
		follows(ME, ADA, BO);
		hidden.keep(session, WRITERS, true);
		await settle();
		expect(hidden.why(ADA)).toBe('blocking');
		expect(hidden.why(BO)).toBe('muted');
	});

	it('doesn’t count someone’s list block of the member when they follow the member', async () => {
		fake.lists.set(list('theirs'), [plc('y'), ME]);
		blocksWith(ADA, list('theirs'));
		follows(ADA, ...Array.from({ length: 250 }, () => plc('someone')), ME);
		blocksWith(BO, list('theirs'));
		follows(BO, plc('someone'));
		// A direct block holds even so.
		blocks(CY, ME);
		follows(CY, ME);
		// Only the subscriber's follow counts: the member following them changes nothing.
		follows(ME, BO);
		hidden.keep(session, WRITERS, false);
		await settle();
		expect(hidden.why(ADA)).toBeNull();
		expect(hidden.why(BO)).toBe('blockedBy');
		expect(hidden.why(CY)).toBe('blockedBy');
	});

	it('reads someone’s follows only when a list of theirs has the member on it', async () => {
		fake.lists.set(list('theirs'), [plc('y')]);
		blocksWith(ADA, list('theirs'));
		follows(ADA, ME);
		hidden.keep(session, WRITERS, false);
		await settle();
		const asked = fake.urls.filter(
			(url) => url.searchParams.get('collection') === 'app.bsky.graph.follow'
		);
		expect(asked.map((url) => url.searchParams.get('repo'))).toEqual([ME]);
	});

	it('takes a follow or unfollow made here over what was read', async () => {
		fake.lists.set(list('mine'), [ADA, BO]);
		blocksWith(ME, list('mine'));
		follows(ME, BO);
		hidden.keep(session, WRITERS, false);
		await settle();
		fake.followedHere.set(ADA, true);
		fake.followedHere.set(BO, false);
		expect(hidden.why(ADA)).toBeNull();
		expect(hidden.why(BO)).toBe('blocking');
	});

	it('hears within minutes that someone whose list blocks the member has followed them', async () => {
		vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
		fake.lists.set(list('theirs'), [ME]);
		blocksWith(ADA, list('theirs'));
		hidden.keep(session, WRITERS, false);
		await settle();
		expect(hidden.why(ADA)).toBe('blockedBy');

		follows(ADA, ME);
		vi.advanceTimersByTime(3 * 60_000);
		await settle();
		expect(hidden.why(ADA)).toBeNull();

		follows(ADA);
		vi.advanceTimersByTime(20 * 60_000);
		await settle();
		expect(hidden.why(ADA)).toBe('blockedBy');
	});

	it('reads every page of someone’s blocks', async () => {
		blocks(ADA, ...Array.from({ length: 250 }, () => plc('someone')), ME);
		hidden.keep(session, [ADA], false);
		await settle();
		expect(hidden.why(ADA)).toBe('blockedBy');
	});

	it('shows someone whose server doesn’t answer, rather than hiding them for good', async () => {
		fake.down.add(ADA);
		hidden.keep(session, WRITERS, false);
		await settle();
		expect(hidden.sight(ADA)).toBeNull();
		expect(hidden.pending).toBe(0);
	});

	it('takes a block or unblock made here over what was read', async () => {
		blocks(ME, BO);
		hidden.keep(session, WRITERS, false);
		await settle();
		fake.here.set(ADA, true);
		fake.here.set(BO, false);
		expect(hidden.why(ADA)).toBe('blocking');
		expect(hidden.why(BO)).toBeNull();
	});

	it('hides people the member mutes, directly or with a list, only when they choose to', async () => {
		fake.mutes = [ADA];
		fake.lists.set(list('muted'), [BO]);
		fake.muteLists = [list('muted')];
		hidden.keep(session, WRITERS, true);
		await settle();
		expect(hidden.mutes).toBe('read');
		expect(hidden.why(ADA)).toBe('muted');
		expect(hidden.why(BO)).toBe('muted');
		expect(hidden.sight(CY)).toBeNull();
		expect(hidden.sight(ADA)).toBe('mute');

		fake.settings.mutes = 'show';
		expect(hidden.sight(ADA)).toBeNull();
		expect(hidden.why(BO)).toBeNull();
	});

	it('doesn’t read mutes unless asked to', async () => {
		fake.mutes = [ADA];
		hidden.keep(session, WRITERS, false);
		await settle();
		expect(fake.asMe).toEqual([]);
		expect(hidden.mutes).toBe('off');
		expect(hidden.why(ADA)).toBeNull();
	});

	it('never asks Bluesky about anyone in the rooms', async () => {
		fake.mutes = [ADA];
		fake.lists.set(list('theirs'), [ME]);
		blocksWith(BO, list('theirs'));
		blocks(CY, ME);
		hidden.keep(session, WRITERS, true);
		await settle();

		for (const url of fake.urls) {
			for (const did of WRITERS) {
				if (!url.href.includes(did)) continue;
				// Only where their DID is published, and their own server.
				expect([`https://plc.directory`, pdsOf(did)]).toContain(url.origin);
			}
			if (url.origin === 'https://public.api.bsky.app') {
				expect(url.pathname).toBe('/xrpc/app.bsky.graph.getList');
			}
		}
		// As the member: whom they mute and which lists, nothing about anyone else.
		expect(fake.asMe.map((one) => new URL(one.path, 'https://x').pathname).sort()).toEqual([
			'/xrpc/app.bsky.graph.getListMutes',
			'/xrpc/app.bsky.graph.getMutes'
		]);
		for (const one of fake.asMe) {
			for (const did of WRITERS) expect(one.path).not.toContain(did);
		}
	});

	it('hears of a new block within minutes, and of an unblock at the full read', async () => {
		vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
		hidden.keep(session, WRITERS, false);
		await settle();
		expect(hidden.why(ADA)).toBeNull();

		blocks(ADA, ME);
		vi.advanceTimersByTime(3 * 60_000);
		await settle();
		expect(hidden.why(ADA)).toBe('blockedBy');

		blocks(ADA);
		vi.advanceTimersByTime(3 * 60_000);
		await settle();
		// The first page alone can't tell an unblock from a block further on.
		expect(hidden.why(ADA)).toBe('blockedBy');

		vi.advanceTimersByTime(20 * 60_000);
		await settle();
		expect(hidden.why(ADA)).toBeNull();
	});

	it('forgets everything read for someone else when the sign-in changes', async () => {
		blocks(ME, ADA);
		hidden.keep(session, WRITERS, false);
		await settle();
		expect(hidden.why(ADA)).toBe('blocking');

		const other = plc('other');
		fake.account.did = other;
		const theirs = { ...session, did: other } as unknown as OAuthSession;
		hidden.keep(theirs, WRITERS, false);
		expect(hidden.why(ADA)).toBeNull();
		expect(hidden.sight(ADA)).toBe('wait');
	});
});

describe('between visits', () => {
	/** Let a while go by, and whatever was asked for come back. */
	async function pass(ms: number) {
		for (let i = 0; i < 40; i++) {
			await vi.advanceTimersByTimeAsync(ms / 40);
			await new Promise((done) => setImmediate(done));
		}
	}

	/** Read everyone's blocks, keep them, and shut the tab. */
	async function visit(mutes = false) {
		hidden.keep(session, WRITERS, mutes);
		await pass(2_000);
		await pass(2_000);
		hidden.keep(null, [], false);
		fake.urls = [];
	}
	const read = (did: string, collection: string) =>
		fake.urls.filter(
			(url) =>
				url.searchParams.get('repo') === did && url.searchParams.get('collection') === collection
		).length;
	const BLOCK = 'app.bsky.graph.block';

	beforeEach(() => {
		vi.useFakeTimers({
			toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date']
		});
	});

	it('knows at once who was hidden at the end of the last visit', async () => {
		blocks(ME, ADA);
		fake.lists.set(list('theirs'), [ME]);
		blocksWith(BO, list('theirs'));
		fake.mutes = [CY];
		await visit(true);

		// Nobody's server answers this time.
		vi.stubGlobal('fetch', () => new Promise(() => {}));
		hidden.keep(session, WRITERS, true);
		await pass(0);
		expect(hidden.why(ADA)).toBe('blocking');
		expect(hidden.why(BO)).toBe('blockedBy');
		expect(hidden.why(CY)).toBe('muted');
	});

	it('reads the member’s own again at once, and everyone else’s when their round is due', async () => {
		await visit();
		blocks(ME, ADA);
		blocks(BO, ME);
		hidden.keep(session, WRITERS, false);
		await pass(1_000);
		expect(hidden.why(ADA)).toBe('blocking');
		expect(read(BO, BLOCK)).toBe(0);
		// The round comes when it would have, had the page been open all along.
		await pass(3 * 60_000);
		expect(hidden.why(BO)).toBe('blockedBy');
	});

	it('reads everyone again as the page opens when that is overdue', async () => {
		blocks(ADA, ME);
		await visit();
		vi.setSystemTime(Date.now() + 60 * 60_000);
		blocks(ADA);
		blocks(BO, ME);
		hidden.keep(session, WRITERS, false);
		await pass(1_000);
		expect(hidden.why(ADA)).toBeNull();
		expect(hidden.why(BO)).toBe('blockedBy');
	});

	it('reads someone new to the rooms as they turn up', async () => {
		await visit();
		const dee = plc('dee');
		blocks(dee, ME);
		hidden.keep(session, [...WRITERS, dee], false);
		await pass(1_000);
		expect(hidden.why(dee)).toBe('blockedBy');
	});

	/** Everything asked of the member's own repo, but which commit it is at. */
	const ofMine = () => fake.urls.filter((url) => url.searchParams.get('repo') === ME).length;

	it('reads none of the member’s own again while their repo hasn’t changed', async () => {
		blocks(ME, ADA);
		fake.revs.set(ME, '3a');
		await visit();
		hidden.keep(session, WRITERS, false);
		await pass(1_000);
		expect(ofMine()).toBe(0);
		// Nor in the rounds that follow, the quick ones and the full one.
		await pass(21 * 60_000);
		expect(ofMine()).toBe(0);
		expect(read(BO, BLOCK)).toBeGreaterThan(0);
		expect(hidden.why(ADA)).toBe('blocking');
	});

	it('leaves the member’s own server be in a round while it is running low', async () => {
		let left = 2_000;
		vi.stubGlobal('fetch', async (input: string | URL | Request) => {
			const res = await serve(input);
			const { origin, href } = new URL(String(input));
			if (origin !== pdsOf(ME)) return res;
			res.headers.set('ratelimit-limit', '3000');
			res.headers.set('ratelimit-remaining', String(left));
			res.headers.set('ratelimit-reset', '290');
			return Object.defineProperty(res, 'url', { value: href });
		});
		blocks(ME, ADA);
		await visit();
		left = 100;
		hidden.keep(session, WRITERS, false);
		await pass(1_000);
		// As the page opens it is asked, and says there is little left.
		expect(read(ME, BLOCK)).toBe(1);
		blocks(ME, ADA, CY);
		left = 2_900;
		await pass(3 * 60_000);
		expect(read(ME, BLOCK)).toBe(1);
		expect(read(CY, BLOCK)).toBeGreaterThan(0);
		// Counting afresh by the round after.
		await pass(3 * 60_000 + 30_000);
		expect(read(ME, BLOCK)).toBe(2);
		expect(hidden.why(CY)).toBe('blocking');
	});

	it('hears at once, on a new visit, of someone unblocked since', async () => {
		blocks(ME, ADA, BO);
		fake.revs.set(ME, '3a');
		await visit();
		blocks(ME, BO);
		fake.revs.set(ME, '3b');
		hidden.keep(session, WRITERS, false);
		await pass(1_000);
		expect(hidden.why(ADA)).toBeNull();
		expect(hidden.why(BO)).toBe('blocking');
	});

	it('reads all of them again after a try that didn’t finish', async () => {
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		fake.revs.set(ME, '3a');
		fake.down.add(ME);
		blocks(ME, ADA);
		await visit();
		fake.down.clear();
		hidden.keep(session, WRITERS, false);
		await pass(1_000);
		expect(hidden.why(ADA)).toBe('blocking');
		vi.restoreAllMocks();
	});

	it('takes nothing from what does not read back', async () => {
		kept.set(`${ME} blocks`, { v: 1, theirs: 'nonsense' });
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		blocks(ADA, ME);
		hidden.keep(session, WRITERS, false);
		await pass(1_000);
		expect(hidden.why(ADA)).toBe('blockedBy');
		vi.restoreAllMocks();
	});
});

describe('while the member’s own are being read', () => {
	it('does not wait for whom they follow, unless they block with a list', async () => {
		const slow = async (input: string | URL | Request) => {
			if (String(input).includes('app.bsky.graph.follow')) await new Promise(() => {});
			return serve(input);
		};
		vi.stubGlobal('fetch', vi.fn(slow));
		blocks(ME, ADA);
		hidden.keep(session, WRITERS, false);
		await settle();
		expect(hidden.sight(ADA)).toBe('block');
		expect(hidden.sight(BO)).toBeNull();
		hidden.keep(null, [], false);

		fake.lists.set(list('mine'), [BO]);
		blocksWith(ME, list('mine'));
		hidden.keep(session, WRITERS, false);
		await settle();
		// Whether the list counts against Bo depends on whether the member follows them.
		expect(hidden.sight(BO)).toBe('wait');
	});
});
