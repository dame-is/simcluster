import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OAuthSession } from '@atproto/oauth-client-browser';

/**
 * The store that reads someone's choices about content warnings
 * (./choices.svelte.ts), against a pretend server of theirs: that it asks
 * only once it is allowed, keeps nothing it doesn't need, and lets go of one
 * person's choices when someone else signs in.
 */

const ME = 'did:plc:me';

const fake = vi.hoisted(() => ({
	account: {
		did: null as string | null,
		readingLabelPrefs: 'yes' as 'yes' | 'no' | 'unknown',
		refused: 0,
		cannotReadLabelPrefs() {
			this.refused++;
		}
	}
}));
vi.mock('#lib/atproto/account.svelte.ts', () => ({ account: fake.account }));

const { labelChoices } = await import('./choices.svelte.ts');

const PREFERENCES = [
	{ $type: 'app.bsky.actor.defs#adultContentPref', enabled: true },
	{ $type: 'app.bsky.actor.defs#contentLabelPref', label: 'sexual', visibility: 'ignore' },
	{ $type: 'app.bsky.actor.defs#mutedWordsPref', items: [{ value: 'a private word' }] }
];

/** A session whose server answers this way, noting what it was asked. */
function sessionFor(did: string, body: unknown = { preferences: PREFERENCES }, status = 200) {
	const asked: { path: string; method?: string; proxy: string | null }[] = [];
	const session = {
		did,
		async fetchHandler(path: string, init?: RequestInit) {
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
	fake.account.did = ME;
	fake.account.readingLabelPrefs = 'yes';
	fake.account.refused = 0;
});

afterEach(() => {
	labelChoices.keep(null, false);
	vi.restoreAllMocks();
});

describe('the store of someone’s choices', () => {
	it('asks nothing until it is allowed, and then once, through their own server', async () => {
		const { session, asked } = sessionFor(ME);
		labelChoices.keep(session, false);
		await settle();
		expect(asked).toEqual([]);
		expect(labelChoices.viewer).toEqual({ did: ME, choices: null });

		labelChoices.keep(session, true);
		labelChoices.keep(session, true);
		await settle();
		expect(asked).toEqual([
			{
				path: '/xrpc/app.bsky.actor.getPreferences?',
				method: 'GET',
				proxy: 'did:web:api.bsky.app#bsky_appview'
			}
		]);
		expect(labelChoices.status).toBe('read');
	});

	it('keeps the choices about warnings, and nothing else in the answer', async () => {
		labelChoices.keep(sessionFor(ME).session, true);
		await settle();
		expect(labelChoices.choices).toEqual({ adult: true, labels: { sexual: 'show' } });
	});

	it('lets go of them when they sign out, and never takes a late answer for someone before', async () => {
		labelChoices.keep(sessionFor(ME).session, true);
		labelChoices.keep(null, true);
		await settle();
		expect(labelChoices.choices).toBeNull();
		expect(labelChoices.status).toBe('off');
	});

	it('says so when their server refuses, and leaves everything covered', async () => {
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		labelChoices.keep(sessionFor(ME, { error: 'InsufficientScope' }, 403).session, true);
		await settle();
		expect(labelChoices.choices).toBeNull();
		expect(labelChoices.status).toBe('error');
		expect(fake.account.refused).toBe(1);
	});
});
