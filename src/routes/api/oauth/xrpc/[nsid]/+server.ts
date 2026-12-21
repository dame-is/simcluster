/**
 * The proxy: a call to the person's own server, made by the site's server
 * with their tokens, which never reach the browser. The page's session
 * object (src/lib/atproto/backend-session.ts) sends every call here, with
 * the method's name as this route's last segment, and gets back exactly
 * what their server answered: status, body and the headers that matter.
 *
 * `[nsid]` and not `[...nsid]`: a rest segment would take slashes, which is
 * what the name check exists to refuse (src/lib/server/oauth/proxy.ts).
 */

import { getOAuthClient } from '#lib/server/oauth/client.ts';
import { fail, guarded, siteOrigin } from '#lib/server/oauth/http.ts';
import {
	checkCall,
	MAX_BODY_BYTES,
	RELAYED_REQUEST_HEADERS,
	RELAYED_RESPONSE_HEADERS,
	upstreamPath
} from '#lib/server/oauth/proxy.ts';
import { allow, LIMITS } from '#lib/server/oauth/rate-limit.ts';
import { isRetriableConnectError } from '#lib/server/oauth/retriable.ts';
import { resolveActor } from '#lib/server/oauth/sessions.ts';
import { bodyForStatus, isGrantOver, isInvalidTokenResponse } from '#lib/server/oauth/upstream.ts';
import type { RequestEvent } from '@sveltejs/kit';

export const prerender = false;

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

async function pass(event: RequestEvent<{ nsid: string }>): Promise<Response> {
	const { request, url, params } = event;
	const origin = siteOrigin(url);
	if (!origin) return fail(400, 'UNKNOWN_HOST', 'Sign in on the site’s own address.');

	const actor = await resolveActor(event, origin);
	if (!actor.ok) return fail(actor.status, actor.code, 'Not signed in.');

	// Read the body before checking it, and hand the library a buffer, not a
	// stream: it won't retry a request with a stream body after refreshing
	// the tokens, so every write would fail when a refresh was due.
	let body: ArrayBuffer | undefined;
	if (request.method === 'POST') {
		const length = Number(request.headers.get('content-length') ?? '0');
		if (length > MAX_BODY_BYTES) return fail(413, 'BODY_TOO_LARGE', 'That is too large to send.');
		body = await request.arrayBuffer();
		if (body.byteLength > MAX_BODY_BYTES) {
			return fail(413, 'BODY_TOO_LARGE', 'That is too large to send.');
		}
	}

	const refused = checkCall({
		nsid: params.nsid,
		method: request.method,
		query: url.searchParams,
		proxy: request.headers.get('atproto-proxy'),
		did: actor.did as `did:${string}:${string}`,
		body
	});
	if (refused) return fail(refused.status, refused.code, refused.message);

	if (!(await allow(`xrpc:${actor.tokenHash}`, LIMITS.xrpc))) {
		return fail(429, 'RATE_LIMITED', 'Too many requests. Wait a moment.');
	}

	const headers: Record<string, string> = {};
	for (const name of RELAYED_REQUEST_HEADERS) {
		const value = request.headers.get(name);
		if (value) headers[name] = value;
	}
	const proxy = request.headers.get('atproto-proxy');
	if (proxy) headers['atproto-proxy'] = proxy;

	const { client, sessionStore } = await getOAuthClient(origin);

	// Another instance may be refreshing these tokens right now; the one that
	// loses reads the winner's new ones after a short wait.
	let session = null;
	let failure: unknown = null;
	for (let attempt = 0; attempt < 3 && !session; attempt++) {
		try {
			session = await client.restore(actor.did);
		} catch (e) {
			failure = e;
			if (attempt === 2) console.warn('[oauth] restore', e instanceof Error ? e.message : e);
			else await sleep(800 * (attempt + 1));
		}
	}
	if (!session) {
		if (isGrantOver(failure)) {
			// The library asked the store to delete it, which this store ignores
			// (stores.ts); this is where that is certain.
			await sessionStore.forceDelete(actor.did).catch(() => {});
			return fail(401, 'GRANT_MISSING', 'Sign in again.');
		}
		return fail(503, 'SESSION_TRANSIENT', 'Your sign-in can’t be picked up just now.');
	}

	const path = upstreamPath(params.nsid, url.search);
	let upstream: Response;
	try {
		upstream = await session.fetchHandler(path, {
			method: request.method,
			headers,
			...(body ? { body } : {})
		});
	} catch (e) {
		if (!isRetriableConnectError(e)) {
			return fail(502, 'UPSTREAM_UNREACHABLE', 'Your server didn’t answer.');
		}
		// The connection never opened, so the request never left: safe to send again, once.
		await sleep(500);
		try {
			upstream = await session.fetchHandler(path, {
				method: request.method,
				headers,
				...(body ? { body } : {})
			});
		} catch {
			return fail(502, 'UPSTREAM_UNREACHABLE', 'Your server didn’t answer.');
		}
	}

	// The library has already tried a refresh and been refused again, so the
	// grant is really over. This is the one place, besides signing out, that
	// deletes it (stores.ts, SealedSessionStore).
	if (isInvalidTokenResponse(upstream)) {
		await sessionStore.forceDelete(actor.did).catch(() => {});
		return fail(401, 'GRANT_MISSING', 'Sign in again.');
	}

	// Their answer as it came. The site's code reads errors off it (XrpcError
	// in src/lib/atproto/xrpc.ts, RecordNotFound among them), so it isn't
	// wrapped in anything.
	const out = new Headers({ 'cache-control': 'no-store' });
	upstream.headers.forEach((value, name) => {
		if (RELAYED_RESPONSE_HEADERS.test(name)) out.set(name, value);
	});
	return new Response(bodyForStatus(upstream.status, await upstream.arrayBuffer()), {
		status: upstream.status,
		statusText: upstream.statusText,
		headers: out
	});
}

export const GET = (event: RequestEvent<{ nsid: string }>) => guarded(() => pass(event));
export const POST = (event: RequestEvent<{ nsid: string }>) => guarded(() => pass(event));
