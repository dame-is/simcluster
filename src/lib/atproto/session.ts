/**
 * A signed-in person's session, as the rest of the site uses it: who they
 * are, and a fetch to their own server as them. Both kinds of sign-in give
 * one (src/lib/atproto/account.svelte.ts): the browser client's
 * OAuthSession, and the one for a sign-in through the site's server
 * (src/lib/atproto/backend-session.ts), whose fetches go through the
 * server's proxy.
 */

import type { OAuthSession } from '@atproto/oauth-client-browser';

export type Session = {
	readonly did: OAuthSession['did'];
	readonly sub: OAuthSession['sub'];
	/** A request to the person's server, as them: `/xrpc/<method>`, and a query. */
	fetchHandler(pathname: `/${string}`, init?: RequestInit): Promise<Response>;
	/** What their server granted, as it said when they signed in. */
	getTokenInfo(refresh?: boolean | 'auto'): Promise<{ scope?: string }>;
	signOut(): Promise<void>;
	readonly serverMetadata: { readonly issuer: string };
};
