import {
	AuthMethodUnsatisfiableError,
	TokenInvalidError,
	TokenRefreshError,
	TokenRevokedError
} from '@atproto/oauth-client-node';
import { describe, expect, it } from 'vitest';
import { StoreError } from './store.ts';
import { bodyForStatus, isGrantOver, isInvalidTokenResponse } from './upstream.ts';

const did = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa';

describe('passing a response on', () => {
	it('drops the body only where a response may not have one', () => {
		const body = new ArrayBuffer(2);
		for (const status of [204, 205, 304]) expect(bodyForStatus(status, body)).toBeNull();
		for (const status of [200, 400, 401, 500]) expect(bodyForStatus(status, body)).toBe(body);
	});

	it('takes a 401 for a dead token only when the challenge says so', () => {
		const answer = (status: number, challenge?: string) =>
			new Response(null, {
				status,
				headers: challenge ? { 'www-authenticate': challenge } : {}
			});
		expect(isInvalidTokenResponse(answer(401, 'DPoP error="invalid_token"'))).toBe(true);
		expect(isInvalidTokenResponse(answer(401, 'Bearer error="invalid_token"'))).toBe(true);
		expect(isInvalidTokenResponse(answer(401))).toBe(false);
		expect(isInvalidTokenResponse(answer(401, 'DPoP error="use_dpop_nonce"'))).toBe(false);
		expect(isInvalidTokenResponse(answer(403, 'DPoP error="invalid_token"'))).toBe(false);
	});
});

describe('when a sign-in is over', () => {
	it('is over when the library says so for certain', () => {
		expect(isGrantOver(new TokenRefreshError(did, 'The session was revoked'))).toBe(true);
		expect(isGrantOver(new TokenRevokedError(did))).toBe(true);
		expect(isGrantOver(new TokenInvalidError(did))).toBe(true);
		expect(isGrantOver(new AuthMethodUnsatisfiableError('key gone'))).toBe(true);
	});

	it('is not over when something may only not have answered', () => {
		expect(isGrantOver(new StoreError('PostgREST GET /rest/v1/oauth_sessions: 503', 503, ''))).toBe(
			false
		);
		expect(isGrantOver(new TypeError('fetch failed'))).toBe(false);
		expect(isGrantOver(new Error('Unsupported state or unable to authenticate data'))).toBe(false);
		expect(isGrantOver(null)).toBe(false);
	});
});
