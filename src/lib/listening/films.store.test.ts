import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { account } from '#lib/atproto/account.svelte.ts';
import { profiles, type Profile } from '#lib/directory/profiles.svelte.ts';
import type { Member } from '#lib/directory/members.ts';
import { makeFilms } from './films.svelte.ts';

/** Whose films are read, whose are shown to whom, and what one bad host does to the rest. */

const ADA = 'did:plc:ada';
const BEA = 'did:plc:bea';
const STRANGER = 'did:plc:stranger';
const FILM = 'com.cinebluster.film';
const LOG = 'com.cinebluster.log';

vi.mock('#lib/landmarks/directory.ts', () => ({
	loadMembers: async () => new Map([ADA, BEA].map((did) => [did, { did } as Member]))
}));

const record = (did: string, tmdbId: number) => ({
	uri: `at://${did}/${FILM}/tmdb-${tmdbId}`,
	value: {
		$type: FILM,
		subject: { $type: 'com.cinebluster.defs#tmdbMovie', tmdbId },
		watched: true,
		createdAt: '2026-12-10T10:00:00.000Z'
	}
});

const profile = (did: string, ...labels: string[]) =>
	({ did, handle: 'x.test', labels: labels.map((val) => ({ val })) }) as Profile;

/** What each account's host answers for its films, page by page. */
let pages: Record<string, (cursor: string | null) => unknown>;
let read: string[];
let relay = true;

beforeEach(() => {
	read = [];
	relay = true;
	pages = {
		[ADA]: () => ({ records: [record(ADA, 1)] }),
		[BEA]: () => ({ records: [record(BEA, 2)] })
	};
	vi.spyOn(account, 'status', 'get').mockReturnValue('out');
	profiles.set(ADA, profile(ADA));
	profiles.set(BEA, profile(BEA));
	vi.stubGlobal('fetch', async (address: string) => {
		const url = new URL(address);
		const ask = url.searchParams;
		if (url.pathname.endsWith('listReposByCollection'))
			return relay
				? Response.json({ repos: [ADA, BEA, STRANGER].map((did) => ({ did })) })
				: new Response('', { status: 502 });
		if (url.pathname.endsWith('resolveMiniDoc'))
			return Response.json({ pds: `https://${ask.get('identifier')!.split(':')[2]}.test` });
		if (url.pathname.endsWith('listRecords')) {
			const repo = ask.get('repo')!;
			read.push(repo);
			if (ask.get('collection') === LOG) return Response.json({ records: [] });
			return Response.json(pages[repo](ask.get('cursor')));
		}
		throw new TypeError(`Nothing answers ${address}`);
	});
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
	profiles.clear();
});

const shown = (films: ReturnType<typeof makeFilms>) => films.rows.map((row) => row.film);

describe('the films in the cluster', () => {
	it('are read once, from people in the Directory only', async () => {
		const films = makeFilms();
		await films.open();
		await films.open();
		expect(films.reading).toBe('done');
		expect(shown(films).sort()).toEqual([1, 2]);
		expect(films.people).toBe(2);
		expect(read).not.toContain(STRANGER);
		expect(read).toHaveLength(4);
	});

	it('leave out someone whose host fails, and say so', async () => {
		pages[BEA] = () => {
			throw new TypeError('fetch failed');
		};
		const films = makeFilms();
		await films.open();
		expect(films.reading).toBe('done');
		expect(shown(films)).toEqual([1]);
		expect(films.missed).toBe(1);
	});

	it('keep what had been read when a later page fails', async () => {
		pages[ADA] = (cursor) => {
			if (cursor) throw new TypeError('fetch failed');
			return { records: [record(ADA, 1)], cursor: 'more' };
		};
		const films = makeFilms();
		await films.open();
		expect(shown(films)).toContain(1);
		expect(films.missed).toBe(1);
	});

	it('stop at a host that goes round in a circle, or never ends', async () => {
		let n = 0;
		pages[ADA] = () => ({ records: [record(ADA, 1)], cursor: 'same' });
		pages[BEA] = () => ({ records: [record(BEA, 2)], cursor: `c${n++}` });
		const films = makeFilms();
		await films.open();
		expect(films.reading).toBe('done');
		// Each has one more read, for their logs.
		expect(read.filter((did) => did === ADA)).toHaveLength(3);
		expect(read.filter((did) => did === BEA)).toHaveLength(11);
	});

	it('can be tried again when the relay didn’t answer', async () => {
		relay = false;
		const films = makeFilms();
		await films.open();
		expect(films.reading).toBe('failed');
		relay = true;
		await films.open();
		expect(films.reading).toBe('done');
		expect(films.rows).toHaveLength(2);
	});
});

describe('who sees whose films', () => {
	const seen = async (status: 'in' | 'out') => {
		vi.spyOn(account, 'status', 'get').mockReturnValue(status);
		const films = makeFilms();
		await films.open();
		return shown(films);
	};

	it('signed out, not those of someone who asks for that', async () => {
		profiles.set(ADA, profile(ADA, '!no-unauthenticated'));
		expect(await seen('out')).toEqual([2]);
		expect((await seen('in')).sort()).toEqual([1, 2]);
	});

	it('signed out, not until it is known whether they ask', async () => {
		profiles.delete(ADA);
		expect(await seen('out')).toEqual([2]);
	});

	it('nobody, those of an account whose profile is gone', async () => {
		profiles.set(ADA, null);
		expect(await seen('out')).toEqual([2]);
		expect(await seen('in')).toEqual([2]);
	});
});
