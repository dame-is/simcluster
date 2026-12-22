/**
 * The site as an atproto OAuth client. A person's server reads this document
 * from the client's id, which is its own address, before it shows them what
 * the site is asking for (https://atproto.com/specs/oauth).
 */

import { SITE_NAME } from '#lib/site.ts';
import { ALL_SCOPE } from './config.ts';

/** Where a sign-in comes back to. */
export const CALLBACK_PATH = '/oauth/callback';

/** Where the client metadata document is served, relative to the site. */
export const METADATA_PATH = '/oauth-client-metadata.json';

/** The metadata for the site served from `origin`, a public https address. */
export function webClientMetadata(origin: string) {
	return {
		client_id: `${origin}${METADATA_PATH}`,
		client_name: SITE_NAME,
		client_uri: origin,
		redirect_uris: [`${origin}${CALLBACK_PATH}`] as [string],
		// Everything the site may ask for. Signing in asks for less (config.ts).
		scope: ALL_SCOPE,
		grant_types: ['authorization_code', 'refresh_token'] as ['authorization_code', 'refresh_token'],
		response_types: ['code'] as ['code'],
		token_endpoint_auth_method: 'none' as const,
		application_type: 'web' as const,
		dpop_bound_access_tokens: true
	};
}

/** Whether `hostname` is this machine, where the site signs in as a loopback client. */
export const isLoopback = (hostname: string) =>
	hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
