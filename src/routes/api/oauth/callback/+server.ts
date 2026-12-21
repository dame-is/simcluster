/**
 * Where a sign-in through the site's server comes back from the person's
 * server: the confidential client's one redirect URI.
 *
 * The site's state is read from the database before the code is traded for
 * tokens, because that is where the flow cookie is checked (stores.ts,
 * AppState), and checking afterwards would be too late. It is also how a
 * failure knows which page to go back to.
 */

import { getOAuthClient, getStateStore } from '#lib/server/oauth/client.ts';
import { safeEqual } from '#lib/server/oauth/crypto.ts';
import { requireConfig } from '#lib/server/oauth/env.ts';
import { fail, guarded, redirect, siteOrigin } from '#lib/server/oauth/http.ts';
import { FLOW_COOKIE, mintAppSession, setSessionCookies } from '#lib/server/oauth/sessions.ts';
import type { AppState } from '#lib/server/oauth/stores.ts';

export const prerender = false;

/** Back to `path` on the site, with why it didn't work for the page to show. */
function back(origin: string, path: string, message: string): Response {
	// Built as a URL, so a path with a #fragment still gets the reason in its query.
	const target = new URL(path, origin);
	target.searchParams.set('oauth_error', message);
	return redirect(target.toString());
}

export async function GET({ url, cookies }) {
	const origin = siteOrigin(url);
	const answer = await guarded(async () => {
		if (!origin) return fail(400, 'UNKNOWN_HOST', 'Sign in on the site’s own address.');
		const config = requireConfig();
		const params = url.searchParams;

		const key = params.get('state');
		const state: AppState | null = key
			? await getStateStore()
					.peekAppState(key)
					.catch(() => null)
			: null;
		const flow = cookies.get(FLOW_COOKIE);
		cookies.delete(FLOW_COOKIE, { path: '/', secure: true });

		// Pressed Deny, or the server refused: nothing went wrong on our side.
		if (params.get('error')) {
			const denied = params.get('error') === 'access_denied';
			return back(
				origin,
				state?.return ?? '/',
				denied ? 'Signing in was cancelled.' : 'Your server didn’t let the sign-in finish.'
			);
		}
		// Usually ten minutes or more at their server, not an attack.
		if (!state) return back(origin, '/', 'That sign-in took too long. Try again.');
		if (!flow || !safeEqual(flow, state.flow)) {
			return back(origin, state.return, 'That sign-in didn’t start in this browser. Try again.');
		}

		const { client } = await getOAuthClient(origin);
		let did: string;
		try {
			({
				session: { did }
			} = await client.callback(params));
		} catch (e) {
			console.warn('[oauth] callback', e instanceof Error ? e.message : e);
			return back(origin, state.return, 'Signing in didn’t finish. Try again in a moment.');
		}

		// The cookie is set here, on the site's own address, so the token is
		// never in a URL, a log, the browser's history or a Referer.
		const session = await mintAppSession(did);
		setSessionCookies(cookies, session.token, config.sessionTtlDays * 86_400);
		return redirect(new URL(state.return, origin).toString());
	});

	// A page of JSON helps nobody arriving here from their server.
	if (answer.status >= 500 && origin) {
		return back(origin, '/', 'Signing in didn’t finish. Try again in a moment.');
	}
	return answer;
}
