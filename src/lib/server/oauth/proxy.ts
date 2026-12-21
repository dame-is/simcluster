/**
 * What the proxy (src/routes/api/oauth/xrpc/[nsid]) passes on to a
 * person's server, as them. Server only, and free of SvelteKit, so it can
 * be tested on its own.
 *
 * The method's name comes in as the route's own path segment and the path
 * to their server is rebuilt here, never taken from the request: the
 * library resolves a path against their server with `new URL(path, aud)`,
 * and an absolute URL there would send their token wherever it named.
 *
 * Every method is one the site calls, found from each call site (own()
 * and uploadBlob() in src/lib/atproto/xrpc.ts, the AppView reads, and
 * @atproto/lex-space's calls to the person's own repo). Adding one is a
 * line here, with a reviewer. Their server still checks every call against
 * what they granted; this list is a second wall in case a session cookie
 * is ever taken.
 */

import {
	APPVIEW_AUDIENCE,
	APPVIEW_METHODS,
	BSKY_METHODS,
	GROUP_METHODS,
	HOST_AUDIENCE,
	HOST_METHODS,
	MOD_METHODS,
	MUTE_METHODS,
	NOTIFY_METHOD,
	RAINSHARE,
	ROOMS_SPACE,
	SETTINGS_TYPE,
	settingsSpace,
	TANGLED_WRITE
} from '#lib/atproto/config.ts';

type Kind = 'query' | 'procedure';

/** Methods that go to the person's own server. */
const OWN: Record<string, Kind> = {
	'com.atproto.repo.getRecord': 'query',
	'com.atproto.repo.listRecords': 'query',
	'com.atproto.repo.createRecord': 'procedure',
	'com.atproto.repo.putRecord': 'procedure',
	'com.atproto.repo.deleteRecord': 'procedure',
	'com.atproto.repo.applyWrites': 'procedure',
	'com.atproto.repo.uploadBlob': 'procedure',
	'com.atproto.server.getServiceAuth': 'query',
	// The person's own records in a space, which @atproto/lex-space reads and
	// writes through their server (SpaceClient.repoXrpc).
	'com.atproto.space.getRecord': 'query',
	'com.atproto.space.listRecords': 'query',
	'com.atproto.space.getRepo': 'query',
	'com.atproto.space.listRepoOps': 'query',
	'com.atproto.space.getLatestCommit': 'query',
	'com.atproto.space.createRecord': 'procedure',
	'com.atproto.space.putRecord': 'procedure',
	'com.atproto.space.deleteRecord': 'procedure',
	'com.atproto.space.applyWrites': 'procedure',
	'com.atproto.space.clearRecords': 'procedure',
	'com.atproto.space.createSpace': 'procedure',
	'com.atproto.space.getDelegationToken': 'query'
};

/** Bluesky's AppView methods, asked through the person's server, signed as them. */
const APPVIEW = new Set<string>([
	...APPVIEW_METHODS,
	BSKY_METHODS.getProfile,
	...Object.values(MUTE_METHODS),
	NOTIFY_METHOD
]);

/** What service-auth tokens may be minted for: the group host's methods, as the person. */
const HOST_LXMS = new Set<string>([
	...Object.values(HOST_METHODS),
	...Object.values(GROUP_METHODS),
	MOD_METHODS.submitReport
]);

/** Request headers passed on. Everything else is dropped. */
export const RELAYED_REQUEST_HEADERS = [
	'content-type',
	'accept',
	'accept-language',
	'atproto-accept-labelers',
	// lex-space asks the person's server for a MAC over what it answers, and
	// checks it (@atproto/space, mac.ts). Without this, every read of their
	// own space records fails that check.
	'accept-signature'
];

/**
 * Response headers passed back. `signature`, `signature-input` and the
 * `atproto-space-*` headers they cover carry that MAC. `content-encoding`
 * and `content-length` are left out: fetch has already decoded the body,
 * and they would describe bytes that are no longer there.
 */
export const RELAYED_RESPONSE_HEADERS =
	/^(content-type|retry-after|ratelimit-.*|atproto-.*|signature|signature-input)$/i;

/** The most a request body may be. Vercel refuses more than 4.5 MB before the function runs. */
export const MAX_BODY_BYTES = 4 * 1024 * 1024;

const NSID_SHAPE = /^[a-z][a-z0-9-]*(\.[a-zA-Z0-9-]+)+\.[a-zA-Z][a-zA-Z0-9]*$/;

const BARE_DID = /^did:(plc:[a-z2-7]{24}|web:[a-zA-Z0-9.%-]+)$/;

export type Refusal = { status: number; code: string; message: string };

export type Call = {
	nsid: string;
	method: string;
	query: URLSearchParams;
	/** The `atproto-proxy` header, if any. */
	proxy: string | null;
	/** Whose session this is. */
	did: `did:${string}:${string}`;
	/** The request body, for the one method whose body is checked (createSpace). */
	body?: ArrayBuffer;
};

const refuse = (status: number, code: string, message: string): Refusal => ({
	status,
	code,
	message
});

/** Null when the call may go to the person's server, or why not. */
export function checkCall(call: Call): Refusal | null {
	const { nsid, method } = call;
	if (!NSID_SHAPE.test(nsid)) return refuse(400, 'INVALID_NSID', 'Not a method name.');

	const appview = APPVIEW.has(nsid);
	const kind: Kind | undefined = appview
		? 'query'
		: Object.hasOwn(OWN, nsid)
			? OWN[nsid]
			: undefined;
	if (!kind) return refuse(403, 'METHOD_NOT_ALLOWED', `${nsid} is not passed on.`);
	if (method !== (kind === 'query' ? 'GET' : 'POST')) {
		return refuse(405, 'WRONG_HTTP_METHOD', `${nsid} takes ${kind === 'query' ? 'GET' : 'POST'}.`);
	}

	// The header names a service the person's server forwards the call to,
	// signed as them, so its value is checked, not just its presence.
	if (appview ? call.proxy !== APPVIEW_AUDIENCE : call.proxy !== null) {
		return refuse(400, 'INVALID_PROXY_TARGET', 'That service is not one the site asks.');
	}

	if (nsid === 'com.atproto.server.getServiceAuth') return checkServiceAuth(call.query);
	if (nsid === 'com.atproto.space.getDelegationToken') {
		const space = call.query.get('space');
		const allowed = [ROOMS_SPACE, RAINSHARE.space, settingsSpace(call.did)];
		if (!space || !allowed.includes(space as (typeof allowed)[number])) {
			return refuse(403, 'SPACE_NOT_ALLOWED', 'Not a space the site uses.');
		}
	}
	if (nsid === 'com.atproto.space.createSpace') return checkCreateSpace(call.body);
	return null;
}

/**
 * Service-auth tokens, which let another service take a call as the
 * person: for the group host's methods at the group host, and for filing an
 * issue on Tangled, whose repository's DID is only known when it is looked
 * up (src/lib/forge/file.ts). That grant is `aud=*` (config.ts, FILE_SCOPES),
 * so here it is held to a bare DID and to that one method.
 */
function checkServiceAuth(query: URLSearchParams): Refusal | null {
	const aud = query.get('aud') ?? '';
	const lxm = query.get('lxm') ?? '';
	if (aud === HOST_AUDIENCE && HOST_LXMS.has(lxm)) return null;
	if (lxm === TANGLED_WRITE && BARE_DID.test(aud)) return null;
	return refuse(403, 'SERVICE_AUTH_NOT_ALLOWED', 'Not a token the site asks for.');
}

/** Only the person's own settings space is ever made (src/lib/atproto/settings-space.ts). */
function checkCreateSpace(body: ArrayBuffer | undefined): Refusal | null {
	try {
		const parsed = JSON.parse(new TextDecoder().decode(body ?? new ArrayBuffer(0))) as unknown;
		if (
			parsed &&
			typeof parsed === 'object' &&
			(parsed as { spaceType?: unknown }).spaceType === SETTINGS_TYPE
		) {
			return null;
		}
	} catch {
		// Refused below.
	}
	return refuse(403, 'SPACE_NOT_ALLOWED', 'The site only makes its settings space.');
}

/** The path on the person's server, built here from a checked method name and the query. */
export function upstreamPath(nsid: string, search: string): `/${string}` {
	return `/xrpc/${nsid}${search}`;
}
