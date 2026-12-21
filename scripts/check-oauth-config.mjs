#!/usr/bin/env node
/**
 * Check the server's sign-in settings before they go to Vercel
 * (docs/backend-oauth.md). It runs the loaders the site runs, so it can't
 * drift from what happens on a deployment, and it prints no secrets.
 *
 * Put the values in a file git ignores (any `.env.*`), then:
 *
 *   node --env-file=.env.production.local --experimental-transform-types \
 *     --no-warnings scripts/check-oauth-config.mjs
 *
 * and delete the file afterwards. It catches what is otherwise found only
 * at the first sign-in: a key that won't load, the public database key in
 * place of the secret one, a schema the Data API doesn't serve (every table
 * answers 404), and a lock that doesn't hold (people signed out at random,
 * with no error anywhere).
 *
 * It reads no one's rows. It takes the lock once under a key of its own and
 * leaves one rate-limit row dated 1970, which it then deletes.
 */

import { randomUUID } from 'node:crypto';

let failed = 0;
function report(ok, what, detail = '') {
	if (ok === false) failed += 1;
	const mark = ok === null ? 'note' : ok ? 'ok  ' : 'FAIL';
	console.log(`  ${mark}  ${what.padEnd(40)} ${detail}`);
}

let env;
try {
	env = await import('../src/lib/server/oauth/env.ts');
} catch (e) {
	console.error(
		'Could not load the site’s code. Run this with --experimental-transform-types (Node 22.7 or later).\n',
		e instanceof Error ? e.message : e
	);
	process.exit(1);
}

let config = null;
try {
	config = env.readConfig();
} catch (e) {
	report(false, 'settings', e instanceof Error ? e.message : String(e));
}
if (!config && !failed) {
	const four = [
		'SIMCLUSTER_OAUTH_JWK_ACTIVE',
		'SIMCLUSTER_DB_URL',
		'SIMCLUSTER_DB_SERVICE_KEY',
		'SIMCLUSTER_SESSION_ENC_KEY'
	];
	for (const name of four) {
		report(Boolean(process.env[name]?.trim()), name, process.env[name]?.trim() ? 'set' : 'missing');
	}
}
if (!config) {
	console.log('\nNothing else can be checked until that is fixed.');
	process.exit(1);
}

report(true, 'SIMCLUSTER_DB_URL', config.dbUrl);
report(
	true,
	'SIMCLUSTER_DB_SCHEMA',
	process.env.SIMCLUSTER_DB_SCHEMA ? config.dbSchema : `${config.dbSchema} (the default)`
);
report(true, 'SIMCLUSTER_SESSION_TTL_DAYS', `${config.sessionTtlDays} days`);

const { getKeyset } = await import('../src/lib/server/oauth/keyset.ts');
try {
	const keys = await getKeyset();
	for (const [i, key] of keys.entries()) {
		const slot = i === 0 ? 'SIMCLUSTER_OAUTH_JWK_ACTIVE' : 'SIMCLUSTER_OAUTH_JWK_RETIRED';
		report(true, slot, `loads as ES256, kid "${key.kid}"`);
	}
	const published = keys.map((key) => key.publicJwk);
	report(
		published.every((jwk) => jwk && !('d' in jwk)),
		'/oauth/jwks.json',
		'would publish public halves only'
	);
} catch (e) {
	report(false, 'signing key', e instanceof Error ? e.message : String(e));
}

const { seal, open } = await import('../src/lib/server/oauth/crypto.ts');
try {
	const probe = { at: Date.now() };
	const back = open(seal(probe, config.sessionEncKey), config.sessionEncKey);
	report(
		back?.at === probe.at,
		'SIMCLUSTER_SESSION_ENC_KEY',
		'decodes to 32 bytes and round-trips'
	);
	report(config.sessionEncKey !== config.dbServiceKey, 'encryption key is not the database key');
} catch (e) {
	report(false, 'SIMCLUSTER_SESSION_ENC_KEY', e instanceof Error ? e.message : String(e));
}

const { getStore } = await import('../src/lib/server/oauth/store.ts');
const store = getStore();
const nothing = '__check-oauth-config__';
const tables = {
	oauth_sessions: 'sub',
	oauth_state: 'key',
	app_sessions: 'token_sha256',
	oauth_locks: 'key',
	rate_limits: 'bucket'
};
let reachable = true;
for (const [table, column] of Object.entries(tables)) {
	try {
		await store.select(table, { [column]: nothing }, column);
		report(true, `${config.dbSchema}.${table}`, 'reachable');
	} catch (e) {
		reachable = false;
		report(false, `${config.dbSchema}.${table}`, e instanceof Error ? e.message : String(e));
	}
}
if (!reachable) {
	report(
		null,
		'if every table failed with 404',
		`add ${config.dbSchema} under Supabase, Data API, Exposed schemas`
	);
}

if (reachable) {
	const key = `check:${randomUUID()}`;
	const [a, b] = [randomUUID(), randomUUID()];
	const take = (holder) =>
		store.rpc('acquire_oauth_lock', { p_key: key, p_holder: holder, p_ttl_seconds: 20 });
	try {
		const first = await take(a);
		const second = await take(b);
		await store.rpc('release_oauth_lock', { p_key: key, p_holder: a });
		const third = await take(b);
		await store.rpc('release_oauth_lock', { p_key: key, p_holder: b });
		report(
			first === true && second === false && third === true,
			'acquire_oauth_lock',
			first === true && second === false && third === true
				? 'serialises: a second holder waits, and gets it once released'
				: `got ${first}, ${second}, ${third}; expected true, false, true`
		);
	} catch (e) {
		report(false, 'acquire_oauth_lock', e instanceof Error ? e.message : String(e));
	}

	const bucket = `check:${randomUUID()}`;
	try {
		const hits = await store.rpc('bump_rate_limit', {
			p_bucket: bucket,
			p_window_start: '1970-01-01T00:00:00Z'
		});
		await store.remove('rate_limits', { bucket });
		report(hits === 1, 'bump_rate_limit', `counted ${hits}`);
	} catch (e) {
		report(false, 'bump_rate_limit', e instanceof Error ? e.message : String(e));
	}
}

const mode = process.env.PUBLIC_AUTH_MODE?.trim();
report(
	null,
	'PUBLIC_AUTH_MODE',
	mode === 'bff'
		? 'bff: new sign-ins go through the server once a build has it'
		: 'not bff: new sign-ins still use the browser client (set it last)'
);

console.log(failed ? `\n${failed} check(s) failed.` : '\nAll checks passed.');
process.exitCode = failed ? 1 : 0;
