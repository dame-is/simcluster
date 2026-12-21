import { generateKeyPairSync } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getOAuthClient, getPublicJwks } from './client.ts';
import { getKeyset } from './keyset.ts';

/** A throwaway key, made for the test and never kept. */
function key(kid: string, extra: Record<string, unknown> = {}) {
	const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
	return JSON.stringify({ ...privateKey.export({ format: 'jwk' }), alg: 'ES256', kid, ...extra });
}

function configure(active: string, retired?: string) {
	vi.stubEnv('SIMCLUSTER_OAUTH_JWK_ACTIVE', active);
	if (retired) vi.stubEnv('SIMCLUSTER_OAUTH_JWK_RETIRED', retired);
	vi.stubEnv('SIMCLUSTER_DB_URL', 'https://db.example');
	vi.stubEnv('SIMCLUSTER_DB_SERVICE_KEY', 'service');
	vi.stubEnv('SIMCLUSTER_SESSION_ENC_KEY', 'ab'.repeat(32));
}

afterEach(() => vi.unstubAllEnvs());

describe('the confidential client', () => {
	it('is accepted by the OAuth library, and publishes only public keys', async () => {
		configure(key('active-1'), key('retired-1'));
		const { client } = await getOAuthClient('https://simcluster.net');
		expect(client.clientMetadata.client_id).toBe(
			'https://simcluster.net/oauth-client-metadata.json'
		);
		const jwks = (await getPublicJwks('https://simcluster.net')) as unknown as {
			keys: Record<string, unknown>[];
		};
		expect(jwks.keys.map((k) => k.kid)).toEqual(['active-1', 'retired-1']);
		for (const published of jwks.keys) expect(published.d).toBeUndefined();
	});

	it('refuses keys without their own kid, of the wrong kind, or public only', async () => {
		configure(key(''));
		await expect(getKeyset()).rejects.toThrow(/kid/);
		configure(key('k', { alg: 'RS256' }));
		await expect(getKeyset()).rejects.toThrow(/ES256/);
		configure(key('k', { d: undefined }));
		await expect(getKeyset()).rejects.toThrow(/private/);
		configure(key('same'), key('same'));
		await expect(getKeyset()).rejects.toThrow(/share a kid/);
		configure('{not json');
		await expect(getKeyset()).rejects.toThrow(/JSON/);
	});
});
