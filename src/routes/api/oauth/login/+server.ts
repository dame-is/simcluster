/**
 * Start a sign-in through the site's server: the page navigates here, and
 * this sends the browser on to the person's server.
 *
 * Each of these is here because the obvious version is wrong:
 *
 * - Only the options below reach `authorize()`, never the rest of the
 *   query. A caller's `prompt=none` on a confidential client would be a
 *   sign-in with no screen at all.
 * - What is asked for comes as part names (src/lib/atproto/backend.ts),
 *   never as a scope, and the scope is built here. An unknown name is
 *   refused, not dropped.
 * - The consent screen is always asked for. A public client always gets
 *   one; a confidential client may not, when the person is already signed
 *   in at their server and has granted all this before.
 * - The sign-in must start from the site's own pages. Otherwise another
 *   site could send a visitor here with an account and server of its own:
 *   the visitor would see a simcluster consent screen there, and agreeing
 *   would sign them in to someone else's account. The flow cookie can't
 *   catch that; it proves the sign-in started in this browser, not that
 *   the person meant it.
 * - A flow cookie ties the sign-in to this browser (stores.ts, AppState).
 */

import { isPart, scopeFor, type Part } from '#lib/atproto/backend.ts';
import { HOSTS } from '#lib/atproto/hosts.ts';
import { getOAuthClient } from '#lib/server/oauth/client.ts';
import { randomToken, sha256Hex } from '#lib/server/oauth/crypto.ts';
import { requireConfig } from '#lib/server/oauth/env.ts';
import { isPublicHttpsAddress } from '#lib/server/oauth/guard.ts';
import { fail, guarded, redirect, siteOrigin } from '#lib/server/oauth/http.ts';
import { allow, callerKey, LIMITS } from '#lib/server/oauth/rate-limit.ts';
import { FLOW_COOKIE, FLOW_MAX_AGE } from '#lib/server/oauth/sessions.ts';
import type { AppState } from '#lib/server/oauth/stores.ts';
import { returnPath } from '#lib/server/oauth/return.ts';

export const prerender = false;

/**
 * Whether the navigation came from the site's own pages. Browsers send
 * Sec-Fetch-Site on every navigation now; Referer is the fallback for one
 * that doesn't. `none` (typed in, a bookmark) is refused too: not an
 * attack, but not a sign-in anyone started either.
 */
function startedHere(request: Request, origin: string): boolean {
	const site = request.headers.get('sec-fetch-site');
	if (site) return site === 'same-origin';
	const referer = request.headers.get('referer');
	if (!referer) return false;
	try {
		return new URL(referer).origin === origin;
	} catch {
		return false;
	}
}

export async function GET({ url, request, cookies }) {
	const origin = siteOrigin(url);
	const params = url.searchParams;
	const back = returnPath(params.get('return')) ?? '/';

	// This is a navigation, so a failure goes back to the page with the
	// reason (`oauth_error`), which the page shows, rather than to a page of JSON.
	const bail = (message: string) => {
		const target = new URL(back, origin ?? url.origin);
		target.searchParams.set('oauth_error', message);
		return redirect(target.toString());
	};

	const answer = await guarded(async () => {
		if (!origin) return fail(400, 'UNKNOWN_HOST', 'Sign in on the site’s own address.');
		requireConfig();

		if (!startedHere(request, origin)) return bail('Start signing in from the sign-in box.');

		if (!(await allow(`login:${sha256Hex(callerKey(request))}`, LIMITS.login))) {
			return bail('Too many sign-ins from here just now. Wait a few minutes.');
		}

		const input = params.get('handle')?.trim();
		if (!input) return bail('Enter a handle to sign in.');

		const create = params.get('create') === '1';
		// Making an account is only at the hosts the sign-in box offers.
		if (create && !HOSTS.some((host) => host.url === input)) {
			return bail('That host isn’t one the site offers.');
		}
		// A server's address makes the library fetch from it, from our server.
		if (/^https?:\/\//i.test(input) && !isPublicHttpsAddress(input)) {
			return bail('That server address can’t be reached.');
		}

		const asked = (params.get('parts') ?? '')
			.split(',')
			.map((s) => s.trim())
			.filter(Boolean);
		if (!asked.every(isPart)) return bail('That sign-in asked for something unknown.');
		const parts = [...new Set(asked)] as Part[];

		if (returnPath(params.get('return')) === null)
			return bail('That sign-in had a bad return address.');

		const flow = randomToken();
		const state: AppState = { flow, return: back, parts };

		const { client } = await getOAuthClient(origin);
		let next: URL;
		try {
			next = await client.authorize(input, {
				scope: scopeFor(create ? [] : parts),
				prompt: create ? 'create' : 'consent',
				state: JSON.stringify(state)
			});
		} catch (e) {
			// Mostly a handle that doesn't resolve, or a server that doesn't answer.
			console.warn('[oauth] authorize', e instanceof Error ? e.message : e);
			return bail(
				create
					? 'That host could not be reached just now. Try again, or pick another.'
					: 'Signing in did not start. Check the handle, or try again in a moment.'
			);
		}

		cookies.set(FLOW_COOKIE, flow, {
			path: '/',
			httpOnly: true,
			secure: true,
			sameSite: 'lax',
			maxAge: FLOW_MAX_AGE
		});
		return redirect(next.toString());
	});

	// Not set up here, or something broke on our side: still a navigation.
	if (answer.status >= 500 && origin) {
		return bail(
			answer.status === 503
				? 'Signing in through the site isn’t set up here yet.'
				: 'Signing in isn’t working just now. Try again in a moment.'
		);
	}
	return answer;
}
