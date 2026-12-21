/**
 * The settings for signing in through the site's own server
 * (docs/backend-oauth.md). Server only: SvelteKit refuses to bundle
 * anything under src/lib/server into the pages.
 *
 * Everything is read when a request needs it, never when a module loads.
 * A build has none of these, and a deployment without them (a fork, a
 * preview) must still serve the site and sign people in with the browser
 * client as before. Missing settings mean "not configured" and the routes
 * answer 503. Settings that are present but wrong are an error, logged, so
 * a typo doesn't pass for a deployment that was never set up.
 */

export type Config = {
	activeJwk: string;
	retiredJwk: string | null;
	dbUrl: string;
	dbServiceKey: string;
	dbSchema: string;
	sessionEncKey: string;
	sessionTtlDays: number;
};

/** Schemas the sessions must never be kept in. `simcluster` is readable by anyone with the site's public key (docs/consumer.md). */
const REFUSED_SCHEMAS = new Set(['public', 'simcluster']);

export const DEFAULT_SCHEMA = 'simcluster_oauth';

function read(name: string): string | null {
	const value = process.env[name]?.trim();
	return value ? value : null;
}

/**
 * The settings, or null when any of the four that matter is missing. Half a
 * configuration (a key with no database, say) counts as none: it would only
 * fail at the first sign-in, looking like an outage.
 */
export function readConfig(): Config | null {
	const activeJwk = read('SIMCLUSTER_OAUTH_JWK_ACTIVE');
	const dbUrl = read('SIMCLUSTER_DB_URL');
	const dbServiceKey = read('SIMCLUSTER_DB_SERVICE_KEY');
	const sessionEncKey = read('SIMCLUSTER_SESSION_ENC_KEY');
	if (!activeJwk || !dbUrl || !dbServiceKey || !sessionEncKey) return null;

	const dbSchema = read('SIMCLUSTER_DB_SCHEMA') ?? DEFAULT_SCHEMA;
	if (!/^[a-z_][a-z0-9_]*$/.test(dbSchema) || REFUSED_SCHEMAS.has(dbSchema)) {
		throw new ConfigError(
			`SIMCLUSTER_DB_SCHEMA "${dbSchema}" can't hold sessions. Use ${DEFAULT_SCHEMA}, which sql/oauth/001_backend_oauth.sql makes.`
		);
	}
	if (!/^https:\/\//.test(dbUrl)) {
		throw new ConfigError('SIMCLUSTER_DB_URL must be the project’s https address.');
	}
	refusePublicKey(dbServiceKey);
	encKeyBytes(sessionEncKey);

	const ttl = Number(read('SIMCLUSTER_SESSION_TTL_DAYS') ?? '30');
	return {
		activeJwk,
		retiredJwk: read('SIMCLUSTER_OAUTH_JWK_RETIRED'),
		dbUrl: dbUrl.replace(/\/+$/, ''),
		dbServiceKey,
		dbSchema,
		sessionEncKey,
		sessionTtlDays: Number.isFinite(ttl) && ttl >= 1 && ttl <= 365 ? ttl : 30
	};
}

/** Whether this deployment can sign people in through its own server. A wrong setting counts as no, and is logged. */
export function isConfigured(): boolean {
	try {
		return readConfig() !== null;
	} catch (e) {
		console.error('[oauth]', e instanceof Error ? e.message : e);
		return false;
	}
}

/** The settings, or a NotConfigured error, which the routes answer with 503. */
export function requireConfig(): Config {
	const config = readConfig();
	if (!config) throw new NotConfigured();
	return config;
}

/**
 * The site's public key in place of the service key is the likeliest
 * mix-up, and it fails late: every table refuses it, and every sign-in
 * looks like an outage. The new-style public key says what it is, and an
 * old-style one says so in its payload.
 */
function refusePublicKey(key: string): void {
	let role: unknown = null;
	if (key.startsWith('sb_publishable_')) role = 'publishable';
	else if (/^[\w-]+\.[\w-]+\.[\w-]+$/.test(key)) {
		try {
			role = JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString('utf8'))?.role;
		} catch {
			role = null;
		}
		if (role === 'service_role') role = null;
	}
	if (role) {
		throw new ConfigError(
			'SIMCLUSTER_DB_SERVICE_KEY is a public key. It must be the secret (service role) key.'
		);
	}
}

/**
 * The encryption key as 32 bytes: 64 hex characters, or base64. Generate
 * one with `openssl rand -hex 32`.
 */
export function encKeyBytes(raw: string): Buffer {
	const trimmed = raw.trim();
	const key = /^[0-9a-fA-F]{64}$/.test(trimmed)
		? Buffer.from(trimmed, 'hex')
		: Buffer.from(trimmed, 'base64');
	if (key.length !== 32) {
		throw new ConfigError(
			'SIMCLUSTER_SESSION_ENC_KEY must be 32 bytes. Generate one with `openssl rand -hex 32`.'
		);
	}
	return key;
}

export class NotConfigured extends Error {
	constructor() {
		super('Signing in through the site’s server is not set up on this deployment.');
		this.name = 'NotConfigured';
	}
}

export class ConfigError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'ConfigError';
	}
}
