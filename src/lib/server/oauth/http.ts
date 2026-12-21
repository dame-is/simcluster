/**
 * What the backend's routes share. Server only.
 */

import { isHttpError, isRedirect } from '@sveltejs/kit';
import { ERROR_HEADER } from '#lib/atproto/backend.ts';
import { ConfigError, NotConfigured } from './env.ts';

/**
 * The site's origin, if this request came to it, or null. Only the address
 * the site was built for (`__SITE_ORIGIN__`) can be the OAuth client: its
 * id is a URL there, and the sign-in comes back there. A preview, the
 * www address or the vercel.app one is refused, so a session never lands
 * on an address that isn't the site's.
 */
export function siteOrigin(url: URL, site: string | null = __SITE_ORIGIN__): string | null {
	if (!site || !site.startsWith('https://')) return null;
	return url.origin === site ? site : null;
}

export function json(body: unknown, status = 200, headers?: Record<string, string>): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: {
			'content-type': 'application/json; charset=utf-8',
			'cache-control': 'no-store',
			...headers
		}
	});
}

/** One of the backend's own failures, named in ERROR_HEADER. */
export function fail(status: number, code: string, error: string): Response {
	return json({ error: code, message: error }, status, { [ERROR_HEADER]: code });
}

/** Go somewhere, and don't let anything keep the answer. */
export function redirect(location: string): Response {
	return new Response(null, { status: 302, headers: { location, 'cache-control': 'no-store' } });
}

/**
 * Run a route, answering 503 when the backend isn't set up here and 500 for
 * anything else, without passing an error's text to whoever asked.
 */
export async function guarded(fn: () => Promise<Response>): Promise<Response> {
	try {
		return await fn();
	} catch (e) {
		if (isRedirect(e) || isHttpError(e)) throw e;
		if (e instanceof NotConfigured) {
			return fail(503, 'NOT_CONFIGURED', 'Signing in through the site is not set up here.');
		}
		if (e instanceof ConfigError) {
			console.error('[oauth]', e.message);
			return fail(503, 'NOT_CONFIGURED', 'Signing in through the site is not set up here.');
		}
		console.error('[oauth]', e instanceof Error ? e.message : e);
		return fail(500, 'INTERNAL_ERROR', 'Something went wrong.');
	}
}
