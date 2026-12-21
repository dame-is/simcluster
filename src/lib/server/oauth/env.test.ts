import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConfigError, isConfigured, NotConfigured, readConfig, requireConfig } from './env.ts';

const FULL = {
	SIMCLUSTER_OAUTH_JWK_ACTIVE: '{"kty":"EC"}',
	SIMCLUSTER_DB_URL: 'https://example.supabase.co/',
	SIMCLUSTER_DB_SERVICE_KEY: 'service',
	SIMCLUSTER_SESSION_ENC_KEY: 'ab'.repeat(32)
};

function set(values: Record<string, string>) {
	for (const [name, value] of Object.entries(values)) vi.stubEnv(name, value);
}

afterEach(() => {
	vi.unstubAllEnvs();
	vi.restoreAllMocks();
});

describe('the backend’s settings', () => {
	it('are none until all four are set', () => {
		for (const leave of Object.keys(FULL)) {
			vi.unstubAllEnvs();
			set({ ...FULL, [leave]: '' });
			expect(readConfig(), leave).toBeNull();
			expect(() => requireConfig()).toThrow(NotConfigured);
		}
	});

	it('read with defaults when they are', () => {
		set(FULL);
		expect(readConfig()).toEqual({
			activeJwk: FULL.SIMCLUSTER_OAUTH_JWK_ACTIVE,
			retiredJwk: null,
			dbUrl: 'https://example.supabase.co',
			dbServiceKey: 'service',
			dbSchema: 'simcluster_oauth',
			sessionEncKey: FULL.SIMCLUSTER_SESSION_ENC_KEY,
			sessionTtlDays: 30
		});
		expect(isConfigured()).toBe(true);
	});

	it('never keep sessions where the public key can read them', () => {
		for (const schema of ['simcluster', 'public', 'Bad-Name']) {
			set({ ...FULL, SIMCLUSTER_DB_SCHEMA: schema });
			expect(() => readConfig()).toThrow(ConfigError);
			vi.spyOn(console, 'error').mockImplementation(() => {});
			expect(isConfigured()).toBe(false);
		}
	});

	it('refuse an encryption key of the wrong size, and a database not on https', () => {
		set({ ...FULL, SIMCLUSTER_SESSION_ENC_KEY: 'abcd' });
		expect(() => readConfig()).toThrow(/32 bytes/);
		set({ ...FULL, SIMCLUSTER_DB_URL: 'http://example.supabase.co' });
		expect(() => readConfig()).toThrow(/https/);
	});

	it('refuse the site’s public key in place of the service key', () => {
		const jwt = (role: string) =>
			['e30', Buffer.from(JSON.stringify({ role })).toString('base64url'), 'sig'].join('.');
		for (const key of ['sb_publishable_abc', jwt('anon'), jwt('authenticated')]) {
			set({ ...FULL, SIMCLUSTER_DB_SERVICE_KEY: key });
			expect(() => readConfig(), key).toThrow(/public key/);
		}
		for (const key of ['sb_secret_abc', jwt('service_role')]) {
			set({ ...FULL, SIMCLUSTER_DB_SERVICE_KEY: key });
			expect(readConfig()?.dbServiceKey).toBe(key);
		}
	});

	it('keep a session length between a day and a year', () => {
		set({ ...FULL, SIMCLUSTER_SESSION_TTL_DAYS: '90' });
		expect(readConfig()?.sessionTtlDays).toBe(90);
		set({ ...FULL, SIMCLUSTER_SESSION_TTL_DAYS: '0' });
		expect(readConfig()?.sessionTtlDays).toBe(30);
		set({ ...FULL, SIMCLUSTER_SESSION_TTL_DAYS: 'lots' });
		expect(readConfig()?.sessionTtlDays).toBe(30);
	});
});
