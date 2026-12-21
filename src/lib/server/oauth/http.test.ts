import { describe, expect, it, vi } from 'vitest';
import { ERROR_HEADER } from '#lib/atproto/backend.ts';
import { NotConfigured } from './env.ts';
import { isPublicHttpsAddress } from './guard.ts';
import { fail, guarded, siteOrigin } from './http.ts';
import { returnPath } from './return.ts';
import { parseAppState } from './stores.ts';
import { bodyForStatus, isInvalidTokenResponse } from './upstream.ts';
import { isRetriableConnectError } from './retriable.ts';

describe('the site’s origin', () => {
	const SITE = 'https://simcluster.net';
	it('is only the address the site was built for, on https', () => {
		expect(siteOrigin(new URL('https://simcluster.net/api/oauth/login'), SITE)).toBe(SITE);
		expect(siteOrigin(new URL('https://www.simcluster.net/x'), SITE)).toBeNull();
		expect(siteOrigin(new URL('https://simcluster-abc.vercel.app/x'), SITE)).toBeNull();
		expect(siteOrigin(new URL('http://127.0.0.1:5173/x'), 'http://127.0.0.1:5173')).toBeNull();
		expect(siteOrigin(new URL('https://simcluster.net/x'), null)).toBeNull();
	});
});

describe('where a sign-in comes back to', () => {
	it('is a path on the site', () => {
		expect(returnPath(null)).toBe('/');
		expect(returnPath('/feed?x=1#top')).toBe('/feed?x=1#top');
		expect(returnPath('/oauth/callback')).toBe('/');
		expect(returnPath('/api/oauth/login')).toBe('/');
	});
	it('is never another site', () => {
		for (const bad of [
			'https://evil.example',
			'//evil.example',
			'/\\evil.example',
			'evil',
			'/x\nSet-Cookie: a=b'
		]) {
			expect(returnPath(bad), bad).toBeNull();
		}
	});
});

describe('a server address typed to sign in at', () => {
	it('must be a public https name', () => {
		expect(isPublicHttpsAddress('https://bsky.social')).toBe(true);
		expect(isPublicHttpsAddress('https://pds.example.com/')).toBe(true);
		for (const bad of [
			'http://bsky.social',
			'https://localhost',
			'https://127.0.0.1',
			'https://0x7f000001',
			'https://[::1]',
			'https://10.0.0.1',
			'https://intranet',
			'https://printer.local',
			'https://db.internal',
			'https://bsky.social:8443',
			'https://user:pass@bsky.social',
			'not a url'
		]) {
			expect(isPublicHttpsAddress(bad), bad).toBe(false);
		}
	});
});

describe('the state carried through a sign-in', () => {
	it('reads back, keeping only known parts', () => {
		expect(
			parseAppState(JSON.stringify({ flow: 'f', return: '/feed', parts: ['post', 'nope', 7] }))
		).toEqual({ flow: 'f', return: '/feed', parts: ['post'] });
	});
	it('is nothing without a flow or a return', () => {
		expect(parseAppState(null)).toBeNull();
		expect(parseAppState('not json')).toBeNull();
		expect(parseAppState(JSON.stringify({ return: '/' }))).toBeNull();
		expect(parseAppState(JSON.stringify({ flow: 'f' }))).toBeNull();
	});
});

describe('answers from the person’s server', () => {
	it('have no body for the statuses that can’t carry one', () => {
		const body = new ArrayBuffer(2);
		expect(bodyForStatus(204, body)).toBeNull();
		expect(bodyForStatus(304, body)).toBeNull();
		expect(bodyForStatus(200, body)).toBe(body);
	});
	it('end the sign-in only when the token is said to be invalid', () => {
		const res = (status: number, challenge?: string) =>
			new Response(null, {
				status,
				headers: challenge ? { 'www-authenticate': challenge } : {}
			});
		expect(isInvalidTokenResponse(res(401, 'DPoP error="invalid_token"'))).toBe(true);
		expect(isInvalidTokenResponse(res(401, 'Bearer error="invalid_token"'))).toBe(true);
		expect(isInvalidTokenResponse(res(401))).toBe(false);
		expect(isInvalidTokenResponse(res(401, 'DPoP error="use_dpop_nonce"'))).toBe(false);
		expect(isInvalidTokenResponse(res(403, 'DPoP error="invalid_token"'))).toBe(false);
	});
	it('are tried again only when the connection never opened', () => {
		const err = (code: string) => Object.assign(new Error('fetch failed'), { cause: { code } });
		expect(isRetriableConnectError(err('ECONNREFUSED'))).toBe(true);
		expect(isRetriableConnectError(err('UND_ERR_CONNECT_TIMEOUT'))).toBe(true);
		expect(isRetriableConnectError(err('ECONNRESET'))).toBe(false);
		expect(isRetriableConnectError(err('UND_ERR_HEADERS_TIMEOUT'))).toBe(false);
	});
});

describe('the routes’ failures', () => {
	it('carry their code in a header the page can tell from a relayed 401', async () => {
		const res = fail(401, 'SESSION_INVALID', 'Not signed in.');
		expect(res.status).toBe(401);
		expect(res.headers.get(ERROR_HEADER)).toBe('SESSION_INVALID');
		expect(res.headers.get('cache-control')).toBe('no-store');
		expect(await res.json()).toEqual({ error: 'SESSION_INVALID', message: 'Not signed in.' });
	});
	it('say 503 when the backend isn’t set up, and nothing of an error’s text', async () => {
		expect((await guarded(() => Promise.reject(new NotConfigured()))).status).toBe(503);
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const res = await guarded(() => Promise.reject(new Error('db password is hunter2')));
		expect(res.status).toBe(500);
		expect(await res.text()).not.toContain('hunter2');
		vi.restoreAllMocks();
	});
});
