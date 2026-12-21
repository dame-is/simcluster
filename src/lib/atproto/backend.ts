/**
 * Signing in through the site's own server (docs/backend-oauth.md): what
 * the pages and the server both need to know, kept in one place so the two
 * can't drift apart. No secrets and no server code: the pages import this.
 *
 * Which way a new sign-in goes is decided when the site is built
 * (`__AUTH_MODE__`, vite.config.ts). The server's routes are under
 * src/routes/api/oauth and their workings under src/lib/server/oauth.
 */

import {
	ANNOUNCE_SCOPES,
	DECLARE_SCOPES,
	FILE_SCOPES,
	FOLLOW_SCOPES,
	MUTE_SCOPES,
	NOTIFY_SCOPES,
	OPTOUT_SCOPES,
	POST_SCOPES,
	REACT_SCOPES,
	SCOPES
} from './config.ts';

/** The server's routes. */
export const BACKEND = {
	login: '/api/oauth/login',
	callback: '/api/oauth/callback',
	session: '/api/oauth/session',
	logout: '/api/oauth/logout',
	xrpc: '/api/oauth/xrpc'
} as const;

/**
 * A cookie the pages can read, saying only that a sign-in through the
 * server probably exists, so a visitor who never signed in doesn't ask the
 * server on every page. It holds no secret: the session itself is in a
 * cookie the pages can't read.
 */
export const SIGNED_IN_COOKIE = 'simcluster_signed_in';

/**
 * The header the server puts on its own failures, naming them. A 401 from
 * the server about the session and a 401 from the person's server about one
 * record look alike otherwise, and only the first means signed out.
 */
export const ERROR_HEADER = 'x-simcluster-oauth-error';

/** The server's codes that mean the sign-in is over. A 503 (SESSION_TRANSIENT) is not one of them. */
export const SESSION_ENDED: ReadonlySet<string> = new Set(['SESSION_INVALID', 'GRANT_MISSING']);

/**
 * What can be asked for on top of signing in, by name. The server takes
 * these names, never a scope, and builds the scope itself, so a link to
 * the sign-in can't ask for more than the site ever would.
 */
export const PART_SCOPES = {
	post: POST_SCOPES,
	react: REACT_SCOPES,
	follow: FOLLOW_SCOPES,
	declare: DECLARE_SCOPES,
	announce: ANNOUNCE_SCOPES,
	notify: NOTIFY_SCOPES,
	optout: OPTOUT_SCOPES,
	file: FILE_SCOPES,
	mutes: MUTE_SCOPES
} as const satisfies Record<string, readonly string[]>;

export type Part = keyof typeof PART_SCOPES;

export const PARTS = Object.keys(PART_SCOPES) as Part[];

export function isPart(value: unknown): value is Part {
	return typeof value === 'string' && Object.hasOwn(PART_SCOPES, value);
}

/** Everything signing in asks for (SCOPES), and these parts on top. */
export function scopeFor(parts: readonly Part[]): string {
	const extra = PARTS.filter((part) => parts.includes(part)).flatMap((part) => PART_SCOPES[part]);
	return [...SCOPES, ...extra].join(' ');
}

/** What /api/oauth/session answers about whoever is signed in. */
export type SessionInfo = {
	did: string;
	/** What their server granted, as a scope string. */
	scope: string | null;
	/** Their server (the tokens' audience). */
	pds: string | null;
	/** Their authorization server. */
	issuer: string | null;
};
