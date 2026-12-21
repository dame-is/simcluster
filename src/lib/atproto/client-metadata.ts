/**
 * The site as an atproto OAuth client. A person's server reads this document
 * from the client's id, which is its own address, before it shows them what
 * the site is asking for (https://atproto.com/specs/oauth).
 *
 * There are two clients, side by side (docs/backend-oauth.md): the browser
 * client, which keeps its session in the browser, and the confidential
 * client, which is the site's own server signing with the site's key. A
 * client's id is the address of its document, and an authorization server
 * checks on every refresh that the client still is what its document says,
 * so neither document may ever change kind or move. Which one a new
 * sign-in uses is `__AUTH_MODE__` (vite.config.ts); sessions of either kind
 * keep working whatever it is.
 *
 * The confidential client has `/oauth-client-metadata.json`. That exact
 * path is what @atproto/oauth-types calls a conventional client id, and the
 * reference PDS's consent screen names such a client by its host alone
 * ("simcluster.net") instead of the whole URL. The browser client had that
 * path until the confidential client came; the release that moved it signed
 * out every browser sign-in once, since their tokens belong to the old id.
 */

import { ALL_SCOPE } from './config.ts';

/** Where a browser-client sign-in comes back to. */
export const CALLBACK_PATH = '/oauth/callback';

/** The browser client's document, relative to the site: its client id. */
export const BROWSER_METADATA_PATH = '/oauth/browser-client-metadata.json';

/** The confidential client's document: its client id. */
export const METADATA_PATH = '/oauth-client-metadata.json';

/** Where a sign-in through the site's server comes back to (src/routes/api/oauth/callback). */
export const SERVER_CALLBACK_PATH = '/api/oauth/callback';

/** The confidential client's public keys. */
export const JWKS_PATH = '/oauth/jwks.json';

/** The browser client's metadata for the site served from `origin`, a public https address. */
export function webClientMetadata(origin: string) {
	return {
		client_id: `${origin}${BROWSER_METADATA_PATH}`,
		client_name: 'simcluster',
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

/**
 * The confidential client's metadata. The server builds its OAuth client
 * from this same object (src/lib/server/oauth/client.ts), so the scope it
 * serves and the scope it asks for can't disagree.
 *
 * The library checks some of this when the client is made, so a mistake
 * fails the first request rather than a later one: `private_key_jwt` needs
 * `token_endpoint_auth_signing_alg`, which must be ES256; `jwks_uri` and
 * `jwks` can't both be given, and `jwks_uri` is what lets a key be rotated.
 */
export function confidentialClientMetadata(origin: string) {
	return {
		client_id: `${origin}${METADATA_PATH}`,
		client_name: 'simcluster',
		client_uri: origin,
		redirect_uris: [`${origin}${SERVER_CALLBACK_PATH}`] as [string],
		scope: ALL_SCOPE,
		grant_types: ['authorization_code', 'refresh_token'] as ['authorization_code', 'refresh_token'],
		response_types: ['code'] as ['code'],
		token_endpoint_auth_method: 'private_key_jwt' as const,
		token_endpoint_auth_signing_alg: 'ES256' as const,
		jwks_uri: `${origin}${JWKS_PATH}`,
		application_type: 'web' as const,
		dpop_bound_access_tokens: true
	};
}

/** Whether `hostname` is this machine, where the site signs in as a loopback client. */
export const isLoopback = (hostname: string) =>
	hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
