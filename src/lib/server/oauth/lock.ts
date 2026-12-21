/**
 * The refresh lock. Server only.
 *
 * An atproto refresh token works once: refreshing gives a new one and ends
 * the old access token. Two server instances refreshing the same person's
 * tokens at once spoil each other's, one wins and the other is told its
 * token is invalid, and to the person it looks like being signed out at
 * random. So refreshes for one account take turns, in two steps:
 *
 * - In this instance, a chain of promises per account, so at most one
 *   request here waits on the database at a time.
 * - Across instances, a row in oauth_locks, taken and given back through
 *   two database functions (sql/oauth/001_backend_oauth.sql).
 *
 * Both give up rather than block: a rare double refresh is better than a
 * sign-in that never finishes. Waiting usually pays off anyway, since by
 * the time it gives up the other instance has saved its new tokens.
 */

import { randomUUID } from 'node:crypto';
import { getStore } from './store.ts';

const TTL_SECONDS = 20;
const MAX_WAIT_MS = 6_000;
const POLL_MIN_MS = 75;
const POLL_MAX_MS = 250;

const chains = new Map<string, Promise<unknown>>();

function withLocalLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
	const prior = chains.get(key) ?? Promise.resolve();
	const run = prior.then(fn, fn);
	// A failure must not hold up whoever is next, and the map must not grow.
	const settled = run.then(
		() => undefined,
		() => undefined
	);
	chains.set(key, settled);
	void settled.then(() => {
		if (chains.get(key) === settled) chains.delete(key);
	});
	return run;
}

async function withDbLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
	let store;
	try {
		store = getStore();
	} catch {
		return fn();
	}
	const holder = randomUUID();
	const deadline = Date.now() + MAX_WAIT_MS;
	let acquired = false;
	while (Date.now() < deadline) {
		try {
			const got = await store.rpc<boolean>('acquire_oauth_lock', {
				p_key: key,
				p_holder: holder,
				p_ttl_seconds: TTL_SECONDS
			});
			if (got === true) {
				acquired = true;
				break;
			}
		} catch {
			// The lock can't be reached: go ahead without it.
			break;
		}
		const wait = POLL_MIN_MS + Math.floor(Math.random() * (POLL_MAX_MS - POLL_MIN_MS));
		await new Promise((done) => setTimeout(done, wait));
	}
	try {
		return await fn();
	} finally {
		if (acquired) {
			await store.rpc('release_oauth_lock', { p_key: key, p_holder: holder }).catch(() => {
				// It runs out by itself after TTL_SECONDS.
			});
		}
	}
}

/** The lock the library wraps each refresh in (`requestLock`). */
export function requestLock<T>(key: string, fn: () => T | PromiseLike<T>): Promise<T> {
	return withLocalLock(key, () => withDbLock(key, async () => fn()));
}
