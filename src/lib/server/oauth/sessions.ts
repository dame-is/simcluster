/**
 * App sessions: what a browser holds when it signs in through the site's
 * server. Server only.
 *
 * The atproto tokens never leave the server. The browser holds a random
 * 32-byte token in a cookie its scripts can't read, and the database keeps
 * only the token's SHA-256, so a copy of the database has nothing in it
 * that can be replayed.
 */

import type { Cookies } from '@sveltejs/kit';
import { SIGNED_IN_COOKIE } from '#lib/atproto/backend.ts';
import { appSessionCache } from './cache.ts';
import { randomToken, sha256Hex } from './crypto.ts';
import { requireConfig } from './env.ts';
import { getStore, TABLE } from './store.ts';

/**
 * `__Host-` cookies must be Secure, for the path `/`, and can't name a
 * domain. That last part is the point: no one can later share the session
 * with every subdomain by widening it to `.simcluster.net`.
 */
export const SESSION_COOKIE = '__Host-simcluster_sid';
/** Ties a sign-in under way to this browser (stores.ts, AppState). */
export const FLOW_COOKIE = '__Host-simcluster_flow';
export const FLOW_MAX_AGE = 600;

const DAY_MS = 86_400_000;

export async function mintAppSession(did: string): Promise<{ token: string; expiresAt: Date }> {
	const config = requireConfig();
	const token = randomToken();
	const expiresAt = new Date(Date.now() + config.sessionTtlDays * DAY_MS);
	await getStore().insert(TABLE.appSessions, {
		token_sha256: sha256Hex(token),
		user_did: did,
		expires_at: expiresAt.toISOString()
	});
	return { token, expiresAt };
}

export type Actor =
	| { ok: true; did: string; tokenHash: string }
	| { ok: false; status: 401 | 403 | 503; code: string };

type Asking = { cookies: Pick<Cookies, 'get'>; request: Request };

/**
 * Who is asking, from the session cookie.
 *
 * 401 means signed out, for certain. 503 means the database didn't answer,
 * and the page should try again and keep the person signed in. Treating
 * the second like the first would sign everyone out whenever the database
 * stumbles.
 */
export async function resolveActor(event: Asking, origin: string): Promise<Actor> {
	const token = event.cookies.get(SESSION_COOKIE);
	if (!token) return { ok: false, status: 401, code: 'SESSION_INVALID' };

	// From the site's own pages only. SameSite=Lax still sends the cookie on
	// a top-level GET from another site, which sends no Origin, so
	// Sec-Fetch-Site is what catches that, on every browser that sends it.
	const from = event.request.headers.get('origin');
	if (from && from !== origin) return { ok: false, status: 403, code: 'CROSS_ORIGIN' };
	const site = event.request.headers.get('sec-fetch-site');
	if (site && site !== 'same-origin' && site !== 'none') {
		return { ok: false, status: 403, code: 'CROSS_SITE' };
	}

	const hash = sha256Hex(token);
	const cached = appSessionCache.get(hash);
	if (cached) {
		if (cached.expiresAt > Date.now()) return { ok: true, did: cached.did, tokenHash: hash };
		appSessionCache.delete(hash);
	}

	let row;
	try {
		row = await getStore().selectOne(
			TABLE.appSessions,
			{ token_sha256: hash },
			'user_did,expires_at'
		);
	} catch {
		return { ok: false, status: 503, code: 'SESSION_TRANSIENT' };
	}
	if (!row) return { ok: false, status: 401, code: 'SESSION_INVALID' };

	const expiresAt = new Date(String(row.expires_at)).getTime();
	if (!(expiresAt > Date.now())) {
		await getStore()
			.remove(TABLE.appSessions, { token_sha256: hash })
			.catch(() => {});
		return { ok: false, status: 401, code: 'SESSION_INVALID' };
	}
	const did = String(row.user_did);
	appSessionCache.set(hash, { did, expiresAt });
	return { ok: true, did, tokenHash: hash };
}

/**
 * Push a session's end back, at most once an hour, so someone who uses the
 * site is never signed out for it. Answers the new end when it moved, so
 * the cookie can be given the same one.
 */
export async function touchAppSession(tokenHash: string): Promise<Date | null> {
	const config = requireConfig();
	try {
		const row = await getStore().selectOne(
			TABLE.appSessions,
			{ token_sha256: tokenHash },
			'last_seen_at'
		);
		if (!row) return null;
		if (Date.now() - new Date(String(row.last_seen_at)).getTime() < 3_600_000) return null;
		const expiresAt = new Date(Date.now() + config.sessionTtlDays * DAY_MS);
		await getStore().update(
			TABLE.appSessions,
			{ token_sha256: tokenHash },
			{ last_seen_at: new Date().toISOString(), expires_at: expiresAt.toISOString() }
		);
		appSessionCache.delete(tokenHash);
		return expiresAt;
	} catch {
		// Not worth failing a request over.
		return null;
	}
}

export async function deleteAppSession(tokenHash: string): Promise<void> {
	appSessionCache.delete(tokenHash);
	await getStore().remove(TABLE.appSessions, { token_sha256: tokenHash });
}

export async function deleteAppSessionsFor(did: string): Promise<void> {
	appSessionCache.deleteWhere((_, value) => value.did === did);
	await getStore().remove(TABLE.appSessions, { user_did: did });
}

/** Set the session cookie and the hint beside it, both lasting `maxAge` seconds. */
export function setSessionCookies(cookies: Cookies, token: string, maxAge: number) {
	cookies.set(SESSION_COOKIE, token, {
		path: '/',
		httpOnly: true,
		secure: true,
		sameSite: 'lax',
		maxAge
	});
	cookies.set(SIGNED_IN_COOKIE, '1', {
		path: '/',
		httpOnly: false,
		secure: true,
		sameSite: 'lax',
		maxAge
	});
}

export function clearSessionCookies(cookies: Cookies) {
	cookies.delete(SESSION_COOKIE, { path: '/', secure: true });
	cookies.delete(SIGNED_IN_COOKIE, { path: '/', secure: true });
}
