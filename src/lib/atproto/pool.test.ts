import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OAuthSession } from '@atproto/oauth-client-browser';
import type { Copied, Got } from './copy.ts';
import type { Pool as Base } from './pool.svelte.ts';

/**
 * How a space with a room of its own (redth.at, Photos, Rainshare) opens on
 * what the group's host has of it, on a first visit. Only the member's own
 * server answers here, with nothing in it, and the host hands over what each test tells it to.
 */

const ME = 'did:plc:me';
const ADA = 'did:plc:ada';
const BO = 'did:plc:bo';
const NOTE = 'net.simcluster.test';

vi.mock('@atproto/lex-space', () => ({
	SpaceClient: {
		openSpace: () => ({
			async *writers() {
				for (const repo of [ME, ADA, BO]) yield { repo, repoRev: '3abc', spaceRev: '3abc' };
			},
			pullRepo: async ({ repo }: { repo: string }) => {
				if (repo !== ME) await new Promise(() => {});
				return { type: 'snapshot', head: { rev: '3abc', state: new Uint8Array(4) }, records: [] };
			}
		})
	}
}));
vi.mock('./saved.ts', () => ({
	readRepos: async () => ({ repos: [], whole: false }),
	writeRepos: async () => true,
	dropSpace: async () => {}
}));
const host = vi.hoisted(() => ({ got: null as Got | null }));
vi.mock('./whole.ts', () => ({
	readWhole: (...[, , , , got]: [unknown, unknown, unknown, unknown, Got]) => {
		host.got = got;
		return new Promise(() => {});
	}
}));

const rec = (repo: string, rkey: string): Copied => ({
	repo,
	collection: NOTE,
	rkey,
	value: {},
	cid: ''
});

let pool: Base & { keys: string[] };

beforeEach(async () => {
	vi.useFakeTimers();
	vi.spyOn(console, 'info').mockImplementation(() => {});
	vi.stubGlobal('document', {
		visibilityState: 'visible',
		addEventListener: vi.fn(),
		removeEventListener: vi.fn()
	});
	const { Pool } = await import('./pool.svelte.ts');
	class Test extends Pool {
		constructor() {
			super({ did: ME } as unknown as OAuthSession, {
				type: 'net.simcluster.pool',
				uri: 'at:space/did:plc:group/net.simcluster.pool/self',
				collections: [NOTE],
				name: 'Test',
				unread: 'It could not be read.'
			});
			void this.start();
		}
		get keys() {
			return [...this.recs.values()].map(({ rkey }) => rkey).sort();
		}
	}
	pool = new Test();
	await vi.advanceTimersByTimeAsync(0);
});

afterEach(() => {
	pool.close();
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe('Pool', () => {
	it('opens once the host has said all of it, and not on the newest alone', () => {
		host.got!([rec(ADA, 'new')], new Set([NOTE]));
		expect(pool.showing).toBe('opening');
		host.got!([rec(BO, 'old')], new Set());
		expect(pool.showing).toBe('live');
		expect(pool.writers).toEqual([ADA, BO]);
		expect(pool.keys).toEqual(['new', 'old']);
	});

	it('stays shut on the newest alone even once everyone else’s server has been given up on for the round', async () => {
		await vi.advanceTimersByTimeAsync(5_000);
		expect(pool.status).toBe('live');
		host.got!([rec(ADA, 'new'), rec(BO, 'new too')], new Set([NOTE]));
		await vi.advanceTimersByTimeAsync(2_000);
		expect(pool.showing).toBe('opening');
		host.got!([rec(BO, 'old')], new Set());
		expect(pool.showing).toBe('live');
		expect(pool.awaited).toBe(0);
	});
});
