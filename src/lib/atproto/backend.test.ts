import { afterEach, describe, expect, it, vi } from 'vitest';
import { ERROR_HEADER, isPart, PART_SCOPES, PARTS, scopeFor } from './backend.ts';
import { goSignIn, probeServerSession, serverSession } from './backend-session.ts';
import {
	BROWSER_METADATA_PATH,
	confidentialClientMetadata,
	METADATA_PATH,
	webClientMetadata
} from './client-metadata.ts';
import { ALL_SCOPE, POST_SCOPES, SCOPE, SCOPES } from './config.ts';

afterEach(() => vi.unstubAllGlobals());

describe('what a sign-in through the server asks for', () => {
	it('is always what signing in asks for, and the named parts on top', () => {
		expect(scopeFor([])).toBe(SCOPE);
		expect(scopeFor(['post'])).toBe([...SCOPES, ...POST_SCOPES].join(' '));
		// The same whatever order they come in.
		expect(scopeFor(['react', 'post'])).toBe(scopeFor(['post', 'react']));
	});

	it('is never more than the site’s documents declare', () => {
		const declared = new Set(ALL_SCOPE.split(' '));
		for (const scope of scopeFor(PARTS).split(' ')) expect(declared.has(scope), scope).toBe(true);
	});

	it('names only known parts', () => {
		expect(isPart('post')).toBe(true);
		expect(isPart('toString')).toBe(false);
		expect(isPart('__proto__')).toBe(false);
		expect(Object.keys(PART_SCOPES).sort()).toEqual([...PARTS].sort());
	});
});

describe('the two clients’ documents', () => {
	const origin = 'https://simcluster.net';

	it('have different ids, and only the confidential one has the conventional path', () => {
		const browser = webClientMetadata(origin);
		const server = confidentialClientMetadata(origin);
		expect(server.client_id).toBe('https://simcluster.net/oauth-client-metadata.json');
		expect(browser.client_id).toBe(`${origin}${BROWSER_METADATA_PATH}`);
		expect(METADATA_PATH).toBe('/oauth-client-metadata.json');
		expect(browser.client_id).not.toBe(server.client_id);
	});

	it('declare the same scope, and the confidential one signs with ES256 keys at its own address', () => {
		const server = confidentialClientMetadata(origin);
		expect(server.scope).toBe(webClientMetadata(origin).scope);
		expect(server.token_endpoint_auth_method).toBe('private_key_jwt');
		expect(server.token_endpoint_auth_signing_alg).toBe('ES256');
		expect(server.jwks_uri).toBe('https://simcluster.net/oauth/jwks.json');
		expect(server.redirect_uris).toEqual(['https://simcluster.net/api/oauth/callback']);
		expect('jwks' in server).toBe(false);
	});
});

describe('a session through the server', () => {
	const info = {
		did: 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa',
		scope: 'atproto',
		pds: 'https://pds.example',
		issuer: 'https://bsky.social'
	};

	it('sends calls to the proxy with the method as a path segment, and the headers that matter', async () => {
		const fetch = vi.fn(async () => new Response('{}', { status: 200 }));
		vi.stubGlobal('fetch', fetch);
		const session = serverSession(info, () => {});
		await session.fetchHandler('/xrpc/com.atproto.space.getRecord?repo=did%3Aplc%3Ax&rkey=self', {
			headers: { 'accept-signature': 'sig', authorization: 'nope', 'atproto-proxy': 'p' }
		});
		const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
		expect(url).toBe('/api/oauth/xrpc/com.atproto.space.getRecord?repo=did%3Aplc%3Ax&rkey=self');
		expect(init.credentials).toBe('same-origin');
		expect(init.headers).toEqual({ 'accept-signature': 'sig', 'atproto-proxy': 'p' });
		await expect(session.getTokenInfo()).resolves.toEqual({ scope: 'atproto' });
		expect(session.serverMetadata.issuer).toBe('https://bsky.social');
	});

	it('refuses anything but an XRPC path', async () => {
		vi.stubGlobal('fetch', vi.fn());
		const session = serverSession(info, () => {});
		await expect(session.fetchHandler('/xrpc/a.b/../../c')).rejects.toThrow(TypeError);
		await expect(session.fetchHandler('/other')).rejects.toThrow(TypeError);
	});

	it('ends only on the server’s own word, not on any 401', async () => {
		const ended = vi.fn();
		const session = serverSession(info, ended);
		vi.stubGlobal('fetch', async () => new Response('{}', { status: 401 }));
		await session.fetchHandler('/xrpc/com.atproto.repo.getRecord');
		expect(ended).not.toHaveBeenCalled();
		vi.stubGlobal(
			'fetch',
			async () => new Response('{}', { status: 401, headers: { [ERROR_HEADER]: 'GRANT_MISSING' } })
		);
		await session.fetchHandler('/xrpc/com.atproto.repo.getRecord');
		expect(ended).toHaveBeenCalledOnce();
	});
});

describe('asking the server who is signed in', () => {
	it('tells signed out from not answering', async () => {
		vi.stubGlobal('fetch', async () => new Response('{}', { status: 401 }));
		expect(await probeServerSession()).toEqual({ status: 'out' });
		vi.stubGlobal('fetch', async () => new Response('{}', { status: 503 }));
		expect(await probeServerSession()).toEqual({ status: 'unavailable' });
		vi.stubGlobal('fetch', async () => {
			throw new TypeError('offline');
		});
		expect(await probeServerSession()).toEqual({ status: 'unavailable' });
		vi.stubGlobal('fetch', async () => Response.json({ did: 'did:plc:x', scope: 'atproto' }));
		expect(await probeServerSession()).toEqual({
			status: 'in',
			info: { did: 'did:plc:x', scope: 'atproto', pds: null, issuer: null }
		});
	});
});

describe('leaving to sign in through the server', () => {
	it('names parts, never a scope', () => {
		const assign = vi.fn();
		vi.stubGlobal('location', { assign });
		goSignIn('alice.example', ['post', 'react'], '/feed?x=1');
		const url = new URL(assign.mock.calls[0][0], 'https://simcluster.net');
		expect(url.pathname).toBe('/api/oauth/login');
		expect(Object.fromEntries(url.searchParams)).toEqual({
			handle: 'alice.example',
			return: '/feed?x=1',
			parts: 'post,react'
		});
	});
});
