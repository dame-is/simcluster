/**
 * Calls to the group host as a person, not as the group: joining, leaving,
 * and asking what the group looks like to them. Each carries service auth, a
 * short-lived token the person's own server signs for the host's `#atgrp`
 * service and one method (Atmosphere Groups §6, "Methods for personal
 * actions"). Tokens are kept in memory for a few minutes, one per method, so
 * a page that asks the host three things asks the person's server once each.
 */

import { HOST, HOST_AUDIENCE } from './config.ts';
import { own, remote, remoteBlob, XrpcError, type Fetcher } from './xrpc.ts';

/** How long a token is asked for. A person's server signs up to an hour ahead. */
const LIFETIME_S = 300;
/** A kept token is not used in its last half minute. */
const MARGIN_MS = 30_000;

type Kept = { token: string; until: number };

const kept = new Map<string, Kept>();
/** Tokens on their way, so that several calls at once wait for the one. */
const coming = new Map<string, Promise<string>>();

const keyOf = (did: string, nsid: string) => `${did} ${nsid}`;

async function token(session: Fetcher & { did: string }, nsid: string): Promise<string> {
	const key = keyOf(session.did, nsid);
	const held = kept.get(key);
	if (held && held.until - MARGIN_MS > Date.now()) return held.token;
	const asked = coming.get(key) ?? sign(session, nsid, key).finally(() => coming.delete(key));
	coming.set(key, asked);
	return asked;
}

async function sign(session: Fetcher & { did: string }, nsid: string, key: string) {
	const exp = Math.floor(Date.now() / 1000) + LIFETIME_S;
	const { token } = await own<{ token: string }>(session, 'com.atproto.server.getServiceAuth', {
		query: { aud: HOST_AUDIENCE, lxm: nsid, exp }
	});
	kept.set(key, { token, until: exp * 1000 });
	return token;
}

/** The host's answers that mean a token has run out, so a fresh one is worth one more try. */
const STALE = new Set(['JwtExpired', 'ExpiredToken', 'BadJwtSignature']);

/** Call a method of the group host as the signed-in person. */
export function asPerson<T>(
	session: Fetcher & { did: string },
	nsid: string,
	options: {
		query?: Record<string, string | number | undefined>;
		body?: unknown;
		signal?: AbortSignal;
	} = {}
): Promise<T> {
	return withToken(session, nsid, (token) => remote<T>(HOST.origin, nsid, { ...options, token }));
}

/** Ask the group host for a file as the signed-in person: what is in it, and what kind of file it says it is. */
export function blobAsPerson(
	session: Fetcher & { did: string },
	nsid: string,
	query: Record<string, string>
): Promise<{ bytes: Uint8Array<ArrayBuffer>; type: string }> {
	return withToken(session, nsid, (token) => remoteBlob(HOST.origin, nsid, { query, token }));
}

/** Make a call with a token for its method, and once more with a fresh one if that had run out. */
async function withToken<T>(
	session: Fetcher & { did: string },
	nsid: string,
	call: (token: string) => Promise<T>
): Promise<T> {
	try {
		return await call(await token(session, nsid));
	} catch (e) {
		if (!(e instanceof XrpcError && e.status === 401 && e.error && STALE.has(e.error))) throw e;
		kept.delete(keyOf(session.did, nsid));
		return call(await token(session, nsid));
	}
}

/** Call a method of the group host that anyone may, signed in or not. */
export const asAnyone = <T>(nsid: string, query?: Record<string, string | undefined>) =>
	remote<T>(HOST.origin, nsid, { query });

/** Forget a person's tokens, as they sign out. */
export function forgetTokens(did: string) {
	for (const key of kept.keys()) if (key.startsWith(`${did} `)) kept.delete(key);
}
