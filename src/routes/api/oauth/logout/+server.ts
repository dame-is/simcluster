/**
 * Sign out of this browser. The grant at the person's server is revoked
 * too, once no other browser is signed in with it.
 */

import { getOAuthClient } from '#lib/server/oauth/client.ts';
import { fail, guarded, json, siteOrigin } from '#lib/server/oauth/http.ts';
import { clearSessionCookies, deleteAppSession, resolveActor } from '#lib/server/oauth/sessions.ts';
import { getStore, TABLE } from '#lib/server/oauth/store.ts';

export const prerender = false;

export async function POST(event) {
	return guarded(async () => {
		const origin = siteOrigin(event.url);
		if (!origin) return fail(400, 'UNKNOWN_HOST', 'Sign in on the site’s own address.');

		// A form on another site can post here without asking first. Signing
		// someone out on another site's say-so is only a nuisance, but still.
		const site = event.request.headers.get('sec-fetch-site');
		if (site && site !== 'same-origin') return fail(403, 'CROSS_SITE', 'Sign out on the site.');

		const actor = await resolveActor(event, origin);
		clearSessionCookies(event.cookies);
		// No session is not an error: they wanted to be signed out, and they are.
		if (!actor.ok) return json({ signedOut: true });

		await deleteAppSession(actor.tokenHash);
		const others = await getStore()
			.select(TABLE.appSessions, { user_did: actor.did }, 'token_sha256')
			.catch(() => null);
		if (others && others.length === 0) {
			const { client, sessionStore } = await getOAuthClient(origin);
			// Revoking can fail (their server is down, the grant is already gone),
			// and the row goes either way.
			await client.revoke(actor.did).catch(() => {});
			await sessionStore.forceDelete(actor.did);
		}
		return json({ signedOut: true });
	});
}
