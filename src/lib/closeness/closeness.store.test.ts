import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OAuthSession } from '@atproto/oauth-client-browser';

/**
 * The store that asks for someone's own scores (./closeness.svelte.ts),
 * against a pretend server of theirs: that it asks only once it is allowed,
 * asks about them alone, and lets go when someone else signs in.
 */

const ME = 'did:plc:me';

const fake = vi.hoisted(() => ({
	account: {
		did: 'did:plc:me',
		readingScores: 'yes' as 'yes' | 'no' | 'unknown',
		refused: 0,
		cannotReadScores() {
			this.refused++;
		}
	}
}));
vi.mock('#lib/atproto/account.svelte.ts', () => ({ account: fake.account }));

const { scores } = await import('./closeness.svelte.ts');

const answerFor = (did: string, score = -0.2) => ({
	snapshot: '2026-12-22',
	accounts: { [did]: { simcluster: score } }
});

/** A session whose server answers this way, noting what it was asked. */
function sessionFor(did: string, answers: { body: unknown; status?: number }[]) {
	const asked: { path: string; method?: string; proxy: string | null }[] = [];
	const session = {
		did,
		async fetchHandler(path: string, init?: RequestInit) {
			const { body, status = 200 } = answers[Math.min(asked.length, answers.length - 1)];
			asked.push({
				path,
				method: init?.method,
				proxy: new Headers(init?.headers).get('atproto-proxy')
			});
			return new Response(JSON.stringify(body), { status });
		}
	} as unknown as OAuthSession;
	return { session, asked };
}

const settle = async () => {
	for (let i = 0; i < 20; i++) await new Promise((done) => setTimeout(done, 0));
};

beforeEach(() => {
	fake.account.readingScores = 'yes';
	fake.account.refused = 0;
	vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
	scores.keep(null, false);
	vi.useRealTimers();
	vi.restoreAllMocks();
});

describe('the store of someone’s own scores', () => {
	it('asks nothing until it is allowed, then once, about them alone, through their own server', async () => {
		const { session, asked } = sessionFor(ME, [{ body: answerFor(ME) }]);
		scores.keep(session, false);
		await settle();
		expect(asked).toEqual([]);

		scores.keep(session, true);
		scores.keep(session, true);
		await settle();
		expect(asked).toEqual([
			{
				path: `/xrpc/ooo.ver.mods.temp.getScores?dids=${encodeURIComponent(ME)}`,
				method: 'GET',
				proxy: 'did:plc:oz2totnf4oo4sj3n7yxvot57#atproto_labeler'
			}
		]);
		expect(scores.status).toBe('read');
		expect(scores.closeness?.scores).toEqual({ simcluster: -0.2 });
	});

	it('waits to hear what the sign-in may do, and asks nothing when that is no', async () => {
		vi.useFakeTimers();
		fake.account.readingScores = 'unknown';
		const { session, asked } = sessionFor(ME, [{ body: answerFor(ME) }]);
		scores.keep(session, true);
		expect(scores.status).toBe('reading');
		scores.keep(session, false);
		await vi.advanceTimersByTimeAsync(5000);
		expect(asked).toEqual([]);
		expect(scores.status).toBe('off');
	});

	it('never takes a late answer for whoever was signed in before', async () => {
		scores.keep(sessionFor(ME, [{ body: answerFor(ME) }]).session, true);
		scores.keep(sessionFor('did:plc:you', [{ body: answerFor('did:plc:you', 0.5) }]).session, true);
		await settle();
		expect(scores.closeness?.scores).toEqual({ simcluster: 0.5 });
		scores.keep(null, true);
		expect(scores.closeness).toBeNull();
		expect(scores.status).toBe('off');
	});

	it('says so when their server hasn’t the permission, so that it can be asked for', async () => {
		const { session } = sessionFor(ME, [{ body: { error: 'ScopeMissingError' }, status: 403 }]);
		scores.keep(session, true);
		await settle();
		expect(fake.account.refused).toBe(1);
	});

	it('can be asked again after the labeler was busy or answered in another shape', async () => {
		const { session, asked } = sessionFor(ME, [
			{ body: { error: 'RateLimitExceeded' }, status: 429 },
			{ body: { scores: [] } },
			{ body: answerFor(ME) }
		]);
		scores.keep(session, true);
		await settle();
		expect(scores.status).toBe('error');
		scores.again();
		await settle();
		expect(scores.status).toBe('error');
		scores.again();
		await settle();
		expect(scores.status).toBe('read');
		// Read, there is nothing to ask again for.
		scores.again();
		await settle();
		expect(asked).toHaveLength(3);
		expect(fake.account.refused).toBe(0);
	});

	it('has a place to draw while the answer may bring one, and not once it can’t', async () => {
		const about = (scores: Record<string, number>) => ({
			snapshot: '2026-12-22',
			accounts: { [ME]: scores }
		});
		expect(scores.placing).toBe(true);
		scores.keep(sessionFor(ME, [{ body: about({ 'simcluster-friends': -0.4 }) }]).session, true);
		await settle();
		expect(scores.placing).toBe(true);
		// No score for them.
		scores.keep(sessionFor(ME, [{ body: about({}) }]).session, true);
		await settle();
		expect(scores.status).toBe('read');
		expect(scores.placing).toBe(false);
		scores.keep(sessionFor(ME, [{ body: {}, status: 503 }]).session, true);
		await settle();
		expect(scores.placing).toBe(false);
		scores.keep(null, false);
		fake.account.readingScores = 'no';
		expect(scores.placing).toBe(false);
	});

	it('gives the label of whoever is signed in, and of nobody else', async () => {
		expect(scores.tier).toBeNull();
		scores.keep(sessionFor(ME, [{ body: answerFor(ME, 0.1) }]).session, true);
		await settle();
		expect(scores.tier).toBe('simcluster');
		fake.account.did = 'did:plc:someone-else';
		expect(scores.tier).toBeNull();
		fake.account.did = ME;
	});
});
