/**
 * Who is signed in through the site's server, asked by the page as it
 * loads when the hint cookie says someone probably is.
 *
 * Two rows answer it: the app session, and what the grant's row keeps
 * beside the tokens. No refresh and no trip to the person's server, since
 * every page load of every signed-in visitor asks this.
 *
 *   200                    signed in
 *   401 SESSION_INVALID    signed out, for certain: forget them here
 *   401 GRANT_MISSING      the session is here but its tokens are gone: the same
 *   503 SESSION_TRANSIENT  the database didn't answer: try again, keep them signed in
 */

import type { SessionInfo } from '#lib/atproto/backend.ts';
import { fail, guarded, json, siteOrigin } from '#lib/server/oauth/http.ts';
import {
	clearSessionCookies,
	deleteAppSession,
	resolveActor,
	SESSION_COOKIE,
	setSessionCookies,
	touchAppSession
} from '#lib/server/oauth/sessions.ts';
import { getStore, TABLE } from '#lib/server/oauth/store.ts';

export const prerender = false;

export async function GET(event) {
	return guarded(async () => {
		const origin = siteOrigin(event.url);
		if (!origin) return fail(400, 'UNKNOWN_HOST', 'Sign in on the site’s own address.');

		const actor = await resolveActor(event, origin);
		if (!actor.ok) {
			// Gone for certain: the cookies go too, so the page stops asking.
			if (actor.status === 401) clearSessionCookies(event.cookies);
			return fail(
				actor.status,
				actor.code,
				actor.status === 503 ? 'Can’t check the session just now.' : 'Not signed in.'
			);
		}

		let grant;
		try {
			grant = await getStore().selectOne(
				TABLE.oauthSessions,
				{ sub: actor.did },
				'granted_scope,pds,issuer'
			);
		} catch {
			return fail(503, 'SESSION_TRANSIENT', 'Can’t check the session just now.');
		}
		if (!grant) {
			// Someone meant this (stores.ts, SealedSessionStore): the session is no use without it.
			await deleteAppSession(actor.tokenHash).catch(() => {});
			clearSessionCookies(event.cookies);
			return fail(401, 'GRANT_MISSING', 'Sign in again.');
		}

		// Their session's end moves back, at most hourly, and the cookies with it,
		// or they'd still run out on the first day's schedule.
		const moved = await touchAppSession(actor.tokenHash);
		const token = event.cookies.get(SESSION_COOKIE);
		if (moved && token) {
			setSessionCookies(
				event.cookies,
				token,
				Math.max(0, Math.floor((moved.getTime() - Date.now()) / 1000))
			);
		}

		const info: SessionInfo = {
			did: actor.did,
			scope: typeof grant.granted_scope === 'string' ? grant.granted_scope : null,
			pds: typeof grant.pds === 'string' ? grant.pds : null,
			issuer: typeof grant.issuer === 'string' ? grant.issuer : null
		};
		return json(info);
	});
}
