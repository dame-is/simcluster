import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	OAuthClient,
	WebcryptoKey,
	type BrowserOAuthClient,
	type OAuthSession,
	type Session
} from '@atproto/oauth-client-browser';
import { endSession } from './sign-out.ts';

/* The OAuth library itself, over a store and a server that a test can hold up. */

const ME = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa';
const PDS = 'https://pds.example.com';

const stored = new Map<string, Session>();
const deleted: string[] = [];
/** The forms the server has been sent, by path. */
let sent: { path: string; form: Record<string, string> }[] = [];
/** The paths whose answers are held back for ever. */
let held: string[] = [];

const answers: Record<string, unknown> = {
	'/.well-known/oauth-authorization-server': {
		issuer: PDS,
		authorization_endpoint: `${PDS}/authorize`,
		token_endpoint: `${PDS}/token`,
		revocation_endpoint: `${PDS}/revoke`,
		pushed_authorization_request_endpoint: `${PDS}/par`,
		require_pushed_authorization_requests: true,
		dpop_signing_alg_values_supported: ['ES256'],
		client_id_metadata_document_supported: true,
		scopes_supported: ['atproto'],
		response_types_supported: ['code'],
		grant_types_supported: ['authorization_code', 'refresh_token'],
		code_challenge_methods_supported: ['S256'],
		token_endpoint_auth_methods_supported: ['none', 'private_key_jwt'],
		authorization_response_iss_parameter_supported: true
	},
	'/.well-known/oauth-protected-resource': { resource: PDS, authorization_servers: [PDS] },
	[`/${ME}`]: {
		'@context': ['https://www.w3.org/ns/did/v1'],
		id: ME,
		service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: PDS }]
	},
	'/revoke': {}
};

async function answer(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
	const request = new Request(input, init);
	const path = decodeURIComponent(new URL(request.url).pathname);
	if (request.method === 'POST')
		sent.push({ path, form: Object.fromEntries(new URLSearchParams(await request.text())) });
	if (held.includes(path)) return new Promise(() => {});
	return Response.json(answers[path] ?? {}, { status: path in answers ? 200 : 404 });
}

const client = () =>
	new OAuthClient({
		clientMetadata: {
			client_id: 'https://site.example.com/client.json',
			redirect_uris: ['https://site.example.com/oauth/callback'],
			scope: 'atproto',
			token_endpoint_auth_method: 'none',
			dpop_bound_access_tokens: true
		},
		responseMode: 'fragment',
		handleResolver: PDS,
		stateStore: { get: async () => undefined, set: async () => {}, del: async () => {} },
		sessionStore: {
			get: async (did) => stored.get(did),
			set: async (did, session) => void stored.set(did, session),
			del: async (did) => void stored.delete(did)
		},
		runtimeImplementation: {
			createKey: () => aKey(),
			getRandomValues: (length) => crypto.getRandomValues(new Uint8Array(length)),
			digest: async (data) =>
				new Uint8Array(await crypto.subtle.digest('SHA-256', data as Uint8Array<ArrayBuffer>))
		},
		fetch: answer,
		onSessionDeleted: (did) => void deleted.push(did)
	}) as BrowserOAuthClient;

/** A key as the browser makes one, which Node's own build of the library does not. */
const aKey = async () =>
	WebcryptoKey.fromKeypair(
		await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, [
			'sign',
			'verify'
		]),
		'key'
	);

const another = () => Promise.reject(new Error('Not needed'));

beforeEach(async () => {
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	sent = [];
	held = [];
	deleted.length = 0;
	stored.set(ME, {
		dpopKey: await aKey(),
		authMethod: { method: 'none' },
		tokenSet: {
			iss: PDS,
			aud: PDS,
			sub: ME,
			scope: 'atproto',
			access_token: 'the token',
			refresh_token: 'the refresh token',
			token_type: 'DPoP'
		}
	});
});

afterEach(() => {
	vi.restoreAllMocks();
	stored.clear();
});

const revoked = () => sent.filter((one) => one.path === '/revoke').map((one) => one.form.token);

describe('ending a session', () => {
	it('takes it out of the browser before the server has answered, and tells the server', async () => {
		const lib = client();
		const session: OAuthSession = await lib.restore(ME, false);
		held = ['/revoke'];
		await endSession(lib, ME, session, another);
		expect(stored.size).toBe(0);
		expect(deleted).toEqual([ME]);
		await vi.waitFor(() => expect(revoked()).toEqual(['the token']));
	});

	it('does not wait for a token that is being renewed', async () => {
		const lib = client();
		const session = await lib.restore(ME, false);
		held = ['/token'];
		void session.getTokenInfo(true).catch(() => {});
		await vi.waitFor(() => expect(sent.map((one) => one.path)).toEqual(['/token']));
		await endSession(lib, ME, session, another);
		expect(stored.size).toBe(0);
		await vi.waitFor(() => expect(revoked()).toEqual(['the token']));
	});

	it('tells the server through another client when the page never picked it up', async () => {
		await endSession(client(), ME, null, async () => client());
		expect(stored.size).toBe(0);
		await vi.waitFor(() => expect(revoked()).toEqual(['the token']));
	});

	it('takes out one that cannot be read', async () => {
		const lib = client();
		vi.spyOn(lib['sessionGetter'], 'getStored').mockRejectedValue(new Error('No key'));
		await endSession(lib, ME, null, another);
		expect(stored.size).toBe(0);
		expect(revoked()).toEqual([]);
	});

	it('does nothing when there is none', async () => {
		stored.clear();
		await endSession(client(), ME, null, another);
		expect(deleted).toEqual([]);
	});
});
