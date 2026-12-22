/**
 * Ending a session the OAuth library keeps, for ./account.svelte.ts: it is
 * taken out of this browser first, and then its server is told.
 *
 * The library's own signOut asks the server first, and waits for a token being
 * renewed in any tab. Here the page waits for neither.
 */

import type { BrowserOAuthClient, OAuthSession } from '@atproto/oauth-client-browser';

/**
 * Take the session for `did` out of this browser, if there is one. The
 * library tells the site's other tabs. What is waited for ends there: the
 * server is told after, through `session` when the page has it, or else
 * through the client `another` gives, since `client` may be put away by then.
 */
export async function endSession(
	client: BrowserOAuthClient,
	did: OAuthSession['did'],
	session: OAuthSession | null,
	another: () => Promise<BrowserOAuthClient>
): Promise<void> {
	// Not public, but nothing that is takes a session out without waiting for its server.
	const sessions = client['sessionGetter'];
	// One that can't be read goes as well. Its server just can't be told.
	const stored = await sessions.getStored(did).catch(() => null);
	if (stored === undefined) return;
	await sessions.delStored(did, new Error('Signed out'));
	if (!stored) return;
	const { tokenSet, authMethod, dpopKey } = stored;
	const tell = async () => {
		const server =
			session?.server ??
			(await (await another()).serverFactory.fromIssuer(tokenSet.iss, authMethod, dpopKey));
		await server.revoke(tokenSet.access_token);
	};
	void tell().catch((e) => console.warn('Sign-out', e));
}
