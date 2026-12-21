import { afterEach, describe, expect, it, vi } from 'vitest';
import { requestLock } from './lock.ts';
import { Store } from './store.ts';

afterEach(() => vi.unstubAllEnvs());

describe('the PostgREST store', () => {
	it('filters with unquoted eq, and names the schema for reads and writes apart', async () => {
		const seen: { url: string; headers: Record<string, string>; method?: string }[] = [];
		const fetcher = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
			seen.push({
				url: String(url),
				headers: init?.headers as Record<string, string>,
				method: init?.method
			});
			return new Response('[{"sub":"did:plc:x"}]', { status: 200 });
		});
		const store = new Store('https://db.example', 'key', 'simcluster_oauth', fetcher);
		expect(await store.selectOne('oauth_sessions', { sub: 'did:plc:x' }, 'sub')).toEqual({
			sub: 'did:plc:x'
		});
		await store.remove('app_sessions', { token_sha256: 'abc' });
		expect(seen[0].url).toBe(
			'https://db.example/rest/v1/oauth_sessions?select=sub&sub=eq.did%3Aplc%3Ax'
		);
		expect(seen[0].headers['accept-profile']).toBe('simcluster_oauth');
		expect(seen[0].headers['content-profile']).toBeUndefined();
		expect(seen[1].method).toBe('DELETE');
		expect(seen[1].headers['content-profile']).toBe('simcluster_oauth');
	});

	it('fails without repeating what the table holds', async () => {
		const store = new Store(
			'https://db.example',
			'key',
			's',
			async () => new Response('relation does not exist', { status: 404 })
		);
		await expect(store.select('oauth_sessions', {})).rejects.toThrow(/404/);
	});
});

describe('the refresh lock', () => {
	it('lets one refresh for an account run at a time, and goes ahead without a database', async () => {
		// No settings: the database half steps aside, and the in-process half still holds.
		const order: string[] = [];
		const slow = (name: string) => async () => {
			order.push(`${name} start`);
			await new Promise((done) => setTimeout(done, 20));
			order.push(`${name} end`);
			return name;
		};
		const results = await Promise.all([
			requestLock('did:plc:x', slow('a')),
			requestLock('did:plc:x', slow('b'))
		]);
		expect(results).toEqual(['a', 'b']);
		expect(order).toEqual(['a start', 'a end', 'b start', 'b end']);
	});

	it('doesn’t let one failure hold up the next', async () => {
		await expect(
			requestLock('did:plc:y', async () => {
				throw new Error('refresh failed');
			})
		).rejects.toThrow('refresh failed');
		expect(await requestLock('did:plc:y', async () => 'ok')).toBe('ok');
	});
});
