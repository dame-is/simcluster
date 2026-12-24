import { afterEach, describe, expect, it, vi } from 'vitest';
import { PAIRWISE } from '#lib/atproto/config.ts';
import { XrpcError } from '#lib/atproto/xrpc.ts';
import { askPairwise, notAllowedToAsk, ownServerFailed } from './call.ts';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const ROOM = { circle: { memberCount: 3 }, me: null, gate: 'member', intros: [] };

/** A sign-in whose server signs whatever it is asked to, or answers as given. */
const signedIn = (answer = () => json({ token: 'signed' })) => ({
	fetchHandler: vi.fn<(url: `/${string}`, init?: RequestInit) => Promise<Response>>(async () =>
		answer()
	)
});

const pairwise = (answer: () => Response) => {
	const fetch = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () => answer());
	vi.stubGlobal('fetch', fetch);
	return fetch;
};

const failure = (promise: Promise<unknown>) => promise.then(() => null).catch((e: unknown) => e);

afterEach(() => vi.unstubAllGlobals());

describe('asking Pairwise', () => {
	it('has the person’s own server sign for that method, and sends it to Pairwise alone', async () => {
		const session = signedIn();
		const fetch = pairwise(() => json(ROOM));
		const view = await askPairwise(session, 'join', { note: 'hi', modes: ['text'] });
		expect(view.circle.members).toBe(3);

		const asked = new URL(session.fetchHandler.mock.calls[0][0], 'https://pds.example');
		expect(asked.pathname).toBe('/xrpc/com.atproto.server.getServiceAuth');
		expect(asked.searchParams.get('aud')).toBe(PAIRWISE.audience);
		expect(asked.searchParams.get('lxm')).toBe(PAIRWISE.methods.join);
		const lasts = Number(asked.searchParams.get('exp')) - Date.now() / 1000;
		expect(lasts).toBeGreaterThan(200);
		expect(lasts).toBeLessThanOrEqual(300);

		const [url, init] = fetch.mock.calls[0];
		expect(url).toBe(`https://pairwise.social/xrpc/${PAIRWISE.methods.join}`);
		expect(init).toMatchObject({ method: 'POST', credentials: 'omit' });
		expect(new Headers(init!.headers).get('authorization')).toBe('Bearer signed');
		expect(JSON.parse(String(init!.body))).toEqual({ note: 'hi', modes: ['text'] });
	});

	it('only reads when there is nothing to change', async () => {
		const fetch = pairwise(() => json(ROOM));
		await askPairwise(signedIn(), 'getRoom');
		expect(fetch.mock.calls[0][1]).toMatchObject({ method: 'GET' });
	});

	it('fails for an answer that isn’t a room', async () => {
		pairwise(() => json({ hello: 'there' }));
		expect(await failure(askPairwise(signedIn(), 'getRoom'))).toBeInstanceOf(XrpcError);
	});
});

describe('whose failure it was', () => {
	it('is the sign-in’s when their server won’t sign for Pairwise, and Pairwise isn’t asked', async () => {
		const fetch = pairwise(() => json(ROOM));
		const e = await failure(
			askPairwise(
				signedIn(() => json({ error: 'ScopeMissingError' }, 403)),
				'getRoom'
			)
		);
		expect(notAllowedToAsk(e)).toBe(true);
		expect(fetch).not.toHaveBeenCalled();
	});

	it('is their server’s when it is having trouble', async () => {
		pairwise(() => json(ROOM));
		const e = await failure(
			askPairwise(
				signedIn(() => json({}, 502)),
				'getRoom'
			)
		);
		expect(notAllowedToAsk(e)).toBe(false);
		expect(ownServerFailed(e)).toBe(true);
	});

	it('is Pairwise’s when it refuses, which is no reason to ask for the permission again', async () => {
		pairwise(() => json({ error: 'NotInGroup', message: 'no' }, 403));
		const e = await failure(askPairwise(signedIn(), 'join', {}));
		expect(e).toMatchObject({ error: 'NotInGroup', status: 403 });
		expect(notAllowedToAsk(e)).toBe(false);
		expect(ownServerFailed(e)).toBe(false);
	});
});
