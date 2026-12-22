/**
 * Small XRPC helpers for the calls the site makes by hand: to a person's own
 * server through their OAuth session, and to the group host with service
 * auth or none. (Space reads and writes go through @atproto/lex-space.)
 */

/** A server's refusal, with the protocol's error name when it gave one. */
export class XrpcError extends Error {
	constructor(
		readonly nsid: string,
		readonly status: number,
		readonly error: string | null,
		message: string
	) {
		super(message);
		this.name = 'XrpcError';
	}
}

/** Anything that can make requests to a person's own server: an OAuth session. */
export type Fetcher = { fetchHandler(url: `/${string}`, init?: RequestInit): Promise<Response> };

type Query = Record<string, string | number | undefined>;

function search(query?: Query): string {
	if (!query) return '';
	const params = new URLSearchParams();
	for (const [key, value] of Object.entries(query)) {
		if (value !== undefined) params.set(key, String(value));
	}
	const s = params.toString();
	return s ? `?${s}` : '';
}

async function answer<T>(nsid: string, res: Response): Promise<T> {
	const text = await res.text();
	let body: unknown = null;
	try {
		body = text ? JSON.parse(text) : null;
	} catch {
		// Not JSON: a proxy's error page, say. Reported as a failure below.
	}
	if (res.ok) return body as T;
	const named = body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
	const error = typeof named.error === 'string' ? named.error : null;
	const message =
		typeof named.message === 'string' ? named.message : `${nsid} failed (${res.status})`;
	throw new XrpcError(nsid, res.status, error, message);
}

/**
 * A call to the person's own server, signed by their session. With `proxy`
 * (a service's DID and fragment), their server passes the call on to that
 * service, signed as them, and hands back its answer.
 */
export async function own<T>(
	session: Fetcher,
	nsid: string,
	options: { query?: Query; body?: unknown; proxy?: string } = {}
): Promise<T> {
	const headers: Record<string, string> = {};
	if (options.proxy) headers['atproto-proxy'] = options.proxy;
	const init: RequestInit =
		options.body === undefined
			? { method: 'GET', headers }
			: {
					method: 'POST',
					headers: { ...headers, 'content-type': 'application/json' },
					body: JSON.stringify(options.body)
				};
	const res = await session.fetchHandler(`/xrpc/${nsid}${search(options.query)}`, init);
	return answer<T>(nsid, res);
}

/** A file sent to the person's own server, which keeps it and answers with a reference to it. */
export async function uploadBlob<T>(session: Fetcher, blob: Blob): Promise<T> {
	const nsid = 'com.atproto.repo.uploadBlob';
	const res = await session.fetchHandler(`/xrpc/${nsid}`, {
		method: 'POST',
		headers: { 'content-type': blob.type || 'application/octet-stream' },
		body: blob
	});
	return answer<T>(nsid, res);
}

/** A call to another server, with a bearer token or none. */
export async function remote<T>(
	origin: string,
	nsid: string,
	options: { query?: Query; body?: unknown; token?: string; signal?: AbortSignal } = {}
): Promise<T> {
	const headers: Record<string, string> = {};
	if (options.token) headers.authorization = `Bearer ${options.token}`;
	if (options.body !== undefined) headers['content-type'] = 'application/json';
	const res = await fetch(`${origin}/xrpc/${nsid}${search(options.query)}`, {
		method: options.body === undefined ? 'GET' : 'POST',
		headers,
		body: options.body === undefined ? undefined : JSON.stringify(options.body),
		credentials: 'omit',
		signal: options.signal
	});
	return answer<T>(nsid, res);
}

/** A file from another server, asked for with a bearer token. A refusal comes back as it does from `remote`. */
export async function remoteBlob(
	origin: string,
	nsid: string,
	options: { query?: Query; token: string }
): Promise<{ bytes: Uint8Array<ArrayBuffer>; type: string }> {
	const res = await fetch(`${origin}/xrpc/${nsid}${search(options.query)}`, {
		headers: { authorization: `Bearer ${options.token}` },
		credentials: 'omit'
	});
	if (!res.ok) return answer(nsid, res);
	return {
		bytes: new Uint8Array(await res.arrayBuffer()),
		type: res.headers.get('content-type') ?? ''
	};
}

/**
 * The names servers give a session that lacks a permission it needs:
 * `ScopeMissingError` is the reference PDS's, `ScopeMissing` a group host's.
 * Signing in again, to grant it, is what helps.
 */
const SCOPE_MISSING = new Set(['ScopeMissing', 'ScopeMissingError', 'InsufficientScope']);

export const missingScope = (error: string | null | undefined) =>
	!!error && SCOPE_MISSING.has(error);

/** Names that mean the person may not do or see this: their roles, not their sign-in. */
const NOT_ALLOWED = new Set([
	'NotAuthorized',
	'Forbidden',
	'AccountNotAuthorized',
	'NotAllowed',
	'CredentialRevoked'
]);

export const notAllowed = (error: string | null | undefined) => !!error && NOT_ALLOWED.has(error);

/** The protocol's name for a failure, and its HTTP status, when the server gave them. */
export function refusalOf(e: unknown): { error?: string; status?: number } {
	if (!e || typeof e !== 'object') return {};
	const { error, status } = e as { error?: unknown; status?: unknown };
	return {
		error: typeof error === 'string' ? error : undefined,
		status: typeof status === 'number' ? status : undefined
	};
}

/**
 * Whether a call to someone's own server failed because it keeps no spaces
 * at all, and not because of who asked or what for. Only for calls to
 * methods of `com.atproto.space`.
 *
 * Tranquil says the method is not implemented, as its 0.10.0 was seen to on
 * 22 December 2026. A reference PDS from before spaces takes it for a method
 * to pass on to Bluesky's AppView, by its source: it says the sign-in lacks
 * the `rpc:` permission for that, which a server that has the method never
 * asks for, or that it has nowhere to pass it to.
 */
export function keepsNoSpaces(e: unknown): boolean {
	const { error, status } = refusalOf(e);
	if (error === 'MethodNotImplemented' || status === 501) return true;
	const message = e instanceof Error ? e.message : '';
	return (
		(missingScope(error) && message.includes('rpc:com.atproto.space.')) ||
		message.includes('No service configured for com.atproto.space.')
	);
}

/**
 * What a failed read or write of a person's own space means for them:
 * `denied` when this sign-in may not use it (they signed in before the
 * site asked for it, say), `unsupported` when their host does not keep
 * spaces, and `error` for anything that might work if tried again.
 */
export function spaceFailure(e: unknown): 'denied' | 'unsupported' | 'error' {
	const { error, status } = refusalOf(e);
	if (keepsNoSpaces(e) || status === 404) return 'unsupported';
	if (missingScope(error) || error === 'AppNotAuthorized' || status === 401 || status === 403) {
		return 'denied';
	}
	return 'error';
}
