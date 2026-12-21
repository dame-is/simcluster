#!/usr/bin/env node
/**
 * Make a signing key for signing in through the site's server
 * (docs/backend-oauth.md): an ES256 (P-256) private key as a JWK, with its
 * own `kid`. The OAuth library takes ES256 only.
 *
 *   node scripts/generate-oauth-key.mjs
 *   node scripts/generate-oauth-key.mjs --kid some-label
 *
 * It prints the key and writes no file. This repository is mirrored in
 * public, and a key in the working tree is one `git add .` from being
 * published. Paste it straight into the Vercel project as
 * SIMCLUSTER_OAUTH_JWK_ACTIVE, for Production only.
 */

import { generateKeyPairSync, randomBytes } from 'node:crypto';

const args = process.argv.slice(2);
const at = args.indexOf('--kid');
const kid =
	at >= 0 && args[at + 1]
		? args[at + 1]
		: `simcluster-${new Date().toISOString().slice(0, 10)}-${randomBytes(3).toString('hex')}`;

const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
// No `use`: the library refuses a key that has both `use` and `alg`.
const jwk = { ...privateKey.export({ format: 'jwk' }), alg: 'ES256', kid };

process.stdout.write(`${JSON.stringify(jwk)}\n`);
process.stderr.write(
	[
		'',
		`That is a new ES256 signing key, kid "${kid}". It is secret.`,
		'',
		'Set it as SIMCLUSTER_OAUTH_JWK_ACTIVE in the Vercel project, for Production',
		'only. The dashboard picks Production, Preview and Development by default,',
		'which would hand it to every preview build.',
		'',
		'To rotate later: set a new key as SIMCLUSTER_OAUTH_JWK_ACTIVE, move the old',
		'one to SIMCLUSTER_OAUTH_JWK_RETIRED, deploy, wait at least ten minutes, then',
		'remove SIMCLUSTER_OAUTH_JWK_RETIRED and deploy again.',
		''
	].join('\n')
);
