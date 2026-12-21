#!/usr/bin/env node
/**
 * Check a deployment's sign-in through the server from outside, with no
 * secrets (docs/backend-oauth.md). It reads only what any visitor can:
 *
 *   node scripts/check-backend-oauth.mjs https://simcluster.net
 *
 * - The confidential client's document is there, is confidential, and asks
 *   for its keys at /oauth/jwks.json.
 * - Those keys are public halves only, each with its own kid.
 * - The browser client's document is still there, at its own address.
 * - Asking who is signed in, with no cookie, says 401: the routes run as a
 *   function. (A 404 means the deployment is still static files.)
 *
 * It can't reach the database without a secret. scripts/check-oauth-config.mjs
 * checks that, before the settings go in; signing in once checks it after.
 */

const origin = (process.argv[2] ?? 'https://simcluster.net').replace(/\/+$/, '');
let failed = 0;

function report(ok, what, detail = '') {
	if (!ok) failed += 1;
	console.log(`${ok ? 'ok  ' : 'FAIL'}  ${what}${detail ? `: ${detail}` : ''}`);
}

async function get(path) {
	const res = await fetch(`${origin}${path}`, { redirect: 'manual' });
	const text = await res.text();
	let json = null;
	try {
		json = JSON.parse(text);
	} catch {
		// Not JSON.
	}
	return { status: res.status, json, headers: res.headers };
}

const meta = await get('/oauth-client-metadata.json');
report(meta.status === 200, 'confidential client document', `HTTP ${meta.status}`);
if (meta.json) {
	report(
		meta.json.client_id === `${origin}/oauth-client-metadata.json`,
		'its client_id is its own address',
		meta.json.client_id
	);
	report(
		meta.json.token_endpoint_auth_method === 'private_key_jwt',
		'it is a confidential client',
		meta.json.token_endpoint_auth_method
	);
	report(
		meta.json.jwks_uri === `${origin}/oauth/jwks.json`,
		'its keys address',
		meta.json.jwks_uri
	);
	report(
		JSON.stringify(meta.json.redirect_uris) === JSON.stringify([`${origin}/api/oauth/callback`]),
		'its redirect URI',
		JSON.stringify(meta.json.redirect_uris)
	);
}

const jwks = await get('/oauth/jwks.json');
const keys = Array.isArray(jwks.json?.keys) ? jwks.json.keys : [];
report(
	jwks.status === 200 && keys.length > 0,
	'public keys',
	`HTTP ${jwks.status}, ${keys.length} key(s)`
);
if (keys.length) {
	report(
		keys.every((key) => !('d' in key)),
		'no private key material published'
	);
	const kids = keys.map((key) => key.kid);
	report(
		kids.every(Boolean) && new Set(kids).size === kids.length,
		'each key has its own kid',
		kids.join(', ')
	);
}

const browser = await get('/oauth/browser-client-metadata.json');
report(
	browser.status === 200 && browser.json?.token_endpoint_auth_method === 'none',
	'browser client document',
	`HTTP ${browser.status}`
);

const session = await get('/api/oauth/session');
report(
	session.status === 401,
	'session check with no cookie answers 401',
	`HTTP ${session.status} ${session.headers.get('x-simcluster-oauth-error') ?? ''}`.trim()
);

console.log(failed ? `\n${failed} check(s) failed.` : '\nAll checks passed.');
process.exitCode = failed ? 1 : 0;
