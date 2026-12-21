/**
 * A sign-in through the site's server, as the page holds it
 * (docs/backend-oauth.md). The page never sees the person's tokens: it
 * holds a cookie it can't read, and every request to their server goes
 * through the site's proxy (src/routes/api/oauth/xrpc), which makes it with
 * their tokens and hands back the answer as it came.
 *
 * So the session here is small: a fetch that sends `/xrpc/<method>` to the
 * proxy instead. Everything that takes a session (own() in xrpc.ts, the
 * spaces through @atproto/lex-space) only needs `did` and `fetchHandler`,
 * and works with this unchanged.
 */

import {
	BACKEND,
	ERROR_HEADER,
	SESSION_ENDED,
	SIGNED_IN_COOKIE,
	type Part,
	type SessionInfo
} from './backend.ts';
import type { Session } from './session.ts';

/**
 * Request headers passed to the proxy, which passes on the same ones.
 * `atproto-proxy` names Bluesky's AppView for the reads asked through it,
 * and `accept-signature` asks for the MAC @atproto/lex-space checks on the
 * person's own space records.
 */
const FORWARD = [
	'content-type',
	'accept',
	'accept-language',
	'atproto-proxy',
	'atproto-accept-labelers',
	'accept-signature'
];

/** Whether the server's cookie says someone is probably signed in through it. */
export function hasSignedInHint(): boolean {
	if (typeof document === 'undefined' || typeof document.cookie !== 'string') return false;
	return document.cookie.split(';').some((part) => part.trim().startsWith(`${SIGNED_IN_COOKIE}=`));
}

function forwarded(init?: RequestInit): Record<string, string> {
	const out: Record<string, string> = {};
	if (!init?.headers) return out;
	const headers = new Headers(init.headers);
	for (const name of FORWARD) {
		const value = headers.get(name);
		if (value) out[name] = value;
	}
	return out;
}

/**
 * The session for whoever /api/oauth/session said is signed in. `ended`
 * is called when the server says the sign-in is over. Only the server's
 * own failures count (ERROR_HEADER): a 401 from their server about one
 * record is passed on as it is, and is not a sign-out.
 */
export function serverSession(info: SessionInfo, ended: () => void): Session {
	const did = info.did as Session['did'];
	return {
		did,
		sub: did,
		async fetchHandler(pathname, init) {
			const at = pathname.indexOf('?');
			const path = at < 0 ? pathname : pathname.slice(0, at);
			const query = at < 0 ? '' : pathname.slice(at);
			const nsid = path.replace(/^\/xrpc\//, '');
			if (nsid === path || nsid.includes('/')) {
				throw new TypeError(`Not an XRPC path: ${path}`);
			}
			const res = await fetch(`${BACKEND.xrpc}/${encodeURIComponent(nsid)}${query}`, {
				method: init?.method ?? 'GET',
				credentials: 'same-origin',
				headers: forwarded(init),
				body: init?.body,
				signal: init?.signal
			});
			const code = res.headers.get(ERROR_HEADER);
			if (code && SESSION_ENDED.has(code)) ended();
			return res;
		},
		// From what the server read off the grant: no refresh, no trip to their server.
		getTokenInfo: async () => ({ scope: info.scope ?? undefined }),
		async signOut() {
			await endServerSession();
		},
		serverMetadata: { issuer: info.issuer ?? '' }
	};
}

/** What asking the server who is signed in came to. */
export type Probe =
	| { status: 'in'; info: SessionInfo }
	/** Signed out for certain. */
	| { status: 'out' }
	/** The server, or the database behind it, didn't answer: try again, and keep them signed in meanwhile. */
	| { status: 'unavailable' };

export async function probeServerSession(): Promise<Probe> {
	let res: Response;
	try {
		res = await fetch(BACKEND.session, { credentials: 'same-origin', cache: 'no-store' });
	} catch {
		// Offline, or the request failed: not a sign-out.
		return { status: 'unavailable' };
	}
	if (res.status === 401) return { status: 'out' };
	if (!res.ok) return { status: 'unavailable' };
	try {
		const info = (await res.json()) as Partial<SessionInfo>;
		if (typeof info.did !== 'string' || !info.did.startsWith('did:')) return { status: 'out' };
		return {
			status: 'in',
			info: {
				did: info.did,
				scope: info.scope ?? null,
				pds: info.pds ?? null,
				issuer: info.issuer ?? null
			}
		};
	} catch {
		return { status: 'unavailable' };
	}
}

/** End this browser's sign-in through the server. Failing (offline) leaves it to run out. */
export async function endServerSession(): Promise<void> {
	await fetch(BACKEND.logout, { method: 'POST', credentials: 'same-origin' }).catch(() => {});
}

/**
 * Leave for the person's server, through the site's: the page goes, and
 * comes back to `back` signed in, or with why not in `oauth_error`.
 */
export function goSignIn(input: string, parts: readonly Part[], back: string, create = false) {
	const query = new URLSearchParams({ handle: input, return: back });
	if (parts.length) query.set('parts', parts.join(','));
	if (create) query.set('create', '1');
	location.assign(`${BACKEND.login}?${query}`);
}

/** Why a sign-in through the server didn't work, if the page was sent back with it. */
export function readSignInError(url: URL): string | null {
	const message = url.searchParams.get('oauth_error');
	return message ? message.slice(0, 300) : null;
}
