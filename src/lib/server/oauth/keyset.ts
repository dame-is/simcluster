/**
 * The keys the site signs with as a confidential OAuth client. Server only.
 *
 * SIMCLUSTER_OAUTH_JWK_ACTIVE signs and is published. SIMCLUSTER_OAUTH_JWK_RETIRED
 * is published but never signs, which is how a key is rotated: publish both,
 * wait out the authorization servers' cache of the key set (about ten
 * minutes), then drop the retired one.
 *
 * Each problem here is an error rather than a warning, because each would
 * otherwise go unnoticed: a key without its own `kid` (rotating would then
 * reuse one id for two keys), a broken retired key (a rotation that only
 * looks done), or no key at all (the library would quietly become a public
 * client under the same client id).
 */

import { JoseKey } from '@atproto/oauth-client-node';
import type { Key } from '@atproto/oauth-client-node';
import { requireConfig } from './env.ts';

async function load(raw: string, slot: string): Promise<Key> {
	let jwk: Record<string, unknown>;
	try {
		jwk = JSON.parse(raw) as Record<string, unknown>;
	} catch {
		throw new Error(`${slot} is not valid JSON.`);
	}
	const kid = jwk.kid;
	if (typeof kid !== 'string' || !kid) {
		throw new Error(
			`${slot} has no "kid". Every key needs its own (scripts/generate-oauth-key.mjs).`
		);
	}
	if (jwk.alg !== 'ES256') {
		throw new Error(`${slot} must be an ES256 key, not ${String(jwk.alg)}.`);
	}
	if (typeof jwk.d !== 'string') {
		throw new Error(`${slot} is a public key. It must be the private one.`);
	}
	try {
		return await JoseKey.fromImportable(jwk as never, kid);
	} catch (e) {
		throw new Error(`${slot} could not be read: ${(e as Error).message}`);
	}
}

let cached: { keys: Key[]; from: string } | null = null;

/** The active key first: the library signs with the first key that fits, and publishes them all. */
export async function getKeyset(): Promise<Key[]> {
	const config = requireConfig();
	const from = `${config.activeJwk}|${config.retiredJwk ?? ''}`;
	if (cached && cached.from === from) return cached.keys;

	const keys = [await load(config.activeJwk, 'SIMCLUSTER_OAUTH_JWK_ACTIVE')];
	if (config.retiredJwk) keys.push(await load(config.retiredJwk, 'SIMCLUSTER_OAUTH_JWK_RETIRED'));
	const kids = keys.map((key) => key.kid);
	if (new Set(kids).size !== kids.length) {
		throw new Error(`The active and retired keys share a kid (${kids.join(', ')}).`);
	}
	cached = { keys, from };
	return keys;
}
