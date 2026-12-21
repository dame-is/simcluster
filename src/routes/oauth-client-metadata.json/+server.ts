/**
 * The confidential client's document (src/lib/atproto/client-metadata.ts),
 * served by the site's server rather than written at build time, so it
 * can be withheld from a deployment that can't back it up.
 */

import { confidentialClientMetadata } from '#lib/atproto/client-metadata.ts';
import { isConfigured } from '#lib/server/oauth/env.ts';
import { json, siteOrigin } from '#lib/server/oauth/http.ts';

export const prerender = false;

export function GET({ url }) {
	const origin = siteOrigin(url);
	// Not found, rather than a browser client's document in its place: an
	// authorization server that read a public document at this address would
	// take the confidential client's id for a public one. And a confidential
	// document whose keys can't be served is a client no one can sign in to.
	if (!origin || !isConfigured()) return new Response('Not found', { status: 404 });
	// Not cached here: authorization servers keep their own copy for minutes,
	// and a second cache in front only hides a deploy.
	return json(confidentialClientMetadata(origin));
}
