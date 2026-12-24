import type { OAuthSession } from '@atproto/oauth-client-browser';
import { describe, expect, it, vi } from 'vitest';
import { KeptSignIn } from './kept-sign-in.ts';

const ME = 'did:plc:me';

/** A session as the library gives one, as far as the site uses it. */
function real() {
	const fetchHandler = vi.fn(async (path: string, _init?: RequestInit) => new Response(path));
	const session = {
		did: ME,
		sub: ME,
		server: { issuer: 'https://pds.example' },
		serverMetadata: { issuer: 'https://pds.example' },
		fetchHandler,
		getTokenInfo: vi.fn(async () => ({ scope: 'atproto' })),
		signOut: vi.fn(async () => {})
	};
	return { session: session as unknown as OAuthSession, fetchHandler };
}

/** Whether a promise has settled yet, and how. */
async function stateOf(promise: Promise<unknown>): Promise<'waiting' | 'done' | 'failed'> {
	const waiting = Symbol();
	return Promise.race([promise, Promise.resolve(waiting)]).then(
		(value) => (value === waiting ? 'waiting' : 'done'),
		() => 'failed'
	);
}

describe('a kept sign-in, while it is picked up', () => {
	it('says whose it is at once', () => {
		const kept = new KeptSignIn(ME);
		expect(kept.did).toBe(ME);
		expect(kept.sub).toBe(ME);
		expect(kept.asSession().did).toBe(ME);
	});

	it('holds a request until the session comes, then sends it through that', async () => {
		const kept = new KeptSignIn(ME);
		const { session, fetchHandler } = real();
		const init = { method: 'POST' };
		const asked = kept.fetchHandler('/xrpc/one', init);
		expect(await stateOf(asked)).toBe('waiting');
		expect(fetchHandler).not.toHaveBeenCalled();

		kept.arrive(session);
		expect(await (await asked).text()).toBe('/xrpc/one');
		expect(fetchHandler).toHaveBeenCalledWith('/xrpc/one', init);
	});

	it('sends what is asked afterwards straight through', async () => {
		const kept = new KeptSignIn(ME);
		const { session, fetchHandler } = real();
		kept.arrive(session);
		await kept.fetchHandler('/xrpc/two');
		expect(fetchHandler).toHaveBeenCalledWith('/xrpc/two', undefined);
		expect(await kept.getTokenInfo(false)).toEqual({ scope: 'atproto' });
	});

	it('knows nothing of their sign-in server until then', () => {
		const kept = new KeptSignIn(ME);
		expect(kept.server).toBeUndefined();
		expect(kept.serverMetadata).toBeUndefined();
		const { session } = real();
		kept.arrive(session);
		expect(kept.server).toBe(session.server);
		expect(kept.serverMetadata?.issuer).toBe('https://pds.example');
	});

	it('still takes a request that was wrapped before the session came', async () => {
		// As src/lib/update/stake.ts does, to count what is being written.
		const kept = new KeptSignIn(ME);
		const as = kept.asSession();
		const send = as.fetchHandler;
		let counted = 0;
		as.fetchHandler = function (path, init) {
			counted++;
			return send.call(this, path, init);
		};
		const { session, fetchHandler } = real();
		const asked = as.fetchHandler('/xrpc/three', { method: 'POST' });
		kept.arrive(session);
		await asked;
		expect(counted).toBe(1);
		expect(fetchHandler).toHaveBeenCalledTimes(1);
	});

	it('fails what waited when the sign-in cannot be picked up, and whatever is asked after', async () => {
		const kept = new KeptSignIn(ME);
		const asked = kept.fetchHandler('/xrpc/one');
		const granted = kept.getTokenInfo(false);
		kept.fail(new Error('The sign-in could not be picked up'));
		await expect(asked).rejects.toThrow(/could not be picked up/);
		await expect(granted).rejects.toThrow(/could not be picked up/);
		await expect(kept.fetchHandler('/xrpc/later')).rejects.toThrow(/could not be picked up/);
	});

	it('lets go of whoever gives up waiting, and sends nothing for them', async () => {
		const kept = new KeptSignIn(ME);
		const { session, fetchHandler } = real();
		const enough = new AbortController();
		const asked = kept.fetchHandler('/xrpc/one', { signal: enough.signal });
		enough.abort(new Error('Took too long'));
		await expect(asked).rejects.toThrow(/Took too long/);

		// One given up on before it was asked is not held at all.
		await expect(kept.fetchHandler('/xrpc/two', { signal: enough.signal })).rejects.toThrow(
			/Took too long/
		);
		kept.arrive(session);
		await Promise.resolve();
		expect(fetchHandler).not.toHaveBeenCalled();
	});
});
