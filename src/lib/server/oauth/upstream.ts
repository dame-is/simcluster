/**
 * Facts about passing a response from a person's server on unchanged, and
 * about when a sign-in is over. Server only, and free of SvelteKit, so it
 * can be tested on its own.
 */

import { isExpectedSessionError } from '@atproto/oauth-client-node';

/** Statuses a Response may not have a body with, even an empty one. */
const NULL_BODY = new Set([204, 205, 304]);

export function bodyForStatus(status: number, body: ArrayBuffer): ArrayBuffer | null {
	return NULL_BODY.has(status) ? null : body;
}

/**
 * Whether the person's server said the access token is no good.
 *
 * The library answers with this response rather than throwing, after it
 * has already tried a refresh and been refused again, so by the time it
 * reaches the proxy the grant is really gone. The challenge is checked, not
 * just the status: a 401 about one record is not a dead sign-in. (This is
 * `isInvalidTokenResponse` in @atproto/oauth-client, which isn't exported.)
 */
export function isInvalidTokenResponse(response: Response): boolean {
	if (response.status !== 401) return false;
	const challenge = response.headers.get('www-authenticate');
	return (
		challenge != null &&
		(challenge.startsWith('Bearer ') || challenge.startsWith('DPoP ')) &&
		challenge.includes('error="invalid_token"')
	);
}

/**
 * Whether a grant that couldn't be picked up is over for certain, so the
 * person should be told to sign in again: their server refused the refresh
 * token, the grant was revoked or deleted, what is stored can't be used, or
 * it was made with a signing key the site no longer has. Anything else (their
 * server or ours not answering, a database that didn't reply) may pass, and
 * signing them out for it would lose a sign-in their server still honours.
 *
 * A stored grant that can't be decrypted is not "over" here: that is a wrong
 * or changed SIMCLUSTER_SESSION_ENC_KEY, and deleting every grant for a
 * setting typed wrong would be worse than the site trying again.
 */
export function isGrantOver(error: unknown): boolean {
	return isExpectedSessionError(error);
}
