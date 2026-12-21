/**
 * The confidential client's public keys, which authorization servers check
 * its signatures against. Kept briefly: they keep their own copy for about
 * ten minutes, and a long cache here would add to how long a rotation takes.
 */

import { isConfigured } from '#lib/server/oauth/env.ts';
import { getPublicJwks } from '#lib/server/oauth/client.ts';
import { siteOrigin } from '#lib/server/oauth/http.ts';

export const prerender = false;

export async function GET({ url }) {
	const origin = siteOrigin(url);
	if (!origin || !isConfigured()) return new Response('Not found', { status: 404 });
	try {
		return new Response(JSON.stringify(await getPublicJwks(origin)), {
			headers: {
				'content-type': 'application/json; charset=utf-8',
				'cache-control': 'public, max-age=60'
			}
		});
	} catch (e) {
		console.error('[oauth] jwks', e instanceof Error ? e.message : e);
		return new Response('Keys unavailable', { status: 500 });
	}
}
