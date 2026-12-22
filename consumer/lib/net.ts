/**
 * Reading the public network: where an account's repo lives (its DID
 * document), its handle (Bluesky's public AppView, which checks handles
 * both ways), and a collection of records from the repo itself.
 */

import { Resolver } from 'node:dns/promises';
import { didOrNull } from './parse.ts';

type Answer = { status: number; body: any; headers: Headers };
export type FetchJson = (url: string) => Promise<Answer>;

type GetOptions = {
	/** Tries after the first. A dropped connection gets three at most. */
	retries?: number;
	timeoutMs?: number;
	/** The longest wait between tries, whatever the server asks for. */
	maxWaitMs?: number;
	/** When to give up, by the clock, whatever is left to try. */
	until?: number;
	/** The longest answer read, in bytes. */
	most?: number;
	redirect?: RequestRedirect;
};

/**
 * A JSON GET that waits out 429s and retries server errors a few times.
 * The status is 0 when the connection drops or the time runs out, and when a
 * good answer is too long or isn't JSON: left as a 200, it would read as an
 * empty list.
 */
export async function getJson(
	url: string,
	{
		retries = 4,
		timeoutMs = 30_000,
		maxWaitMs = 5 * 60_000,
		until = Infinity,
		most = 16 * 1024 * 1024,
		redirect = 'follow'
	}: GetOptions = {}
): Promise<Answer> {
	for (let attempt = 0; ; attempt++) {
		const left = until - Date.now();
		if (left <= 0) return unanswered('out of time');
		let res: Response;
		let text: string | null;
		try {
			res = await fetch(url, {
				headers: { Accept: 'application/json' },
				redirect,
				signal: AbortSignal.timeout(Math.min(timeoutMs, left))
			});
			if ((res.status === 429 || res.status >= 500) && attempt < retries) {
				const reset = Number(res.headers.get('ratelimit-reset')) * 1000;
				const after = Number(res.headers.get('retry-after')) * 1000;
				const asked =
					Number.isFinite(reset) && reset > Date.now()
						? reset - Date.now() + 500
						: Number.isFinite(after) && after > 0
							? after
							: 1000 * 2 ** attempt;
				const wait = Math.min(asked, maxWaitMs);
				if (Date.now() + wait < until) {
					await sleep(wait);
					continue;
				}
			}
			text = await textOf(res, most);
		} catch (e) {
			if (attempt < Math.min(retries, 3)) {
				await sleep(1000 * 2 ** attempt);
				continue;
			}
			return unanswered(String((e as Error)?.message ?? e));
		}
		let error = 'the answer is too long';
		if (text !== null) {
			try {
				return { status: res.status, body: JSON.parse(text), headers: res.headers };
			} catch {
				error = 'the answer isn’t JSON';
			}
		}
		return res.ok
			? { status: 0, body: { error }, headers: res.headers }
			: { status: res.status, body: null, headers: res.headers };
	}
}

const unanswered = (error: string): Answer => ({
	status: 0,
	body: { error },
	headers: new Headers()
});

/**
 * An answer's text, or null if it is longer than `most` bytes, counted once
 * any compression is undone. A longer one is dropped partway, not held whole.
 */
export async function textOf(res: Response, most: number): Promise<string | null> {
	const decoder = new TextDecoder();
	let text = '';
	let read = 0;
	for await (const chunk of res.body ?? []) {
		read += chunk.byteLength;
		if (read > most) return null;
		text += decoder.decode(chunk, { stream: true });
	}
	return text + decoder.decode();
}

/** How a DID document is read: only from the address its DID gives, and only a short one. */
export const DOC: GetOptions = { most: 256 * 1024, redirect: 'manual' };

/**
 * How a repo is read: from the server its DID document names and nowhere
 * that server points to. Some servers answer with a whole collection at once,
 * so a page has room for more than the hundred records asked for.
 */
export const REPO: GetOptions = { most: 8 * 1024 * 1024, redirect: 'manual' };

/** Where a did:web's document is, on its own host. */
const DID_JSON = '/.well-known/did.json';

/** A DID document for something that is waiting on it, such as a proof: one retry, and seconds rather than minutes. */
export const getDoc: FetchJson = async (url) =>
	url.endsWith(DID_JSON) && !(await dnsAnswers(new URL(url).hostname))
		? unanswered('DNS doesn’t answer')
		: getJson(url, { ...DOC, retries: 1, timeoutMs: 5000, maxWaitMs: 2000 });

/** How long DNS is given, where node would give it twenty seconds. */
const DNS_MS = 2000;

/** Ask DNS something, for `DNS_MS` at most. */
export async function askDns<T>(
	ask: (dns: Resolver) => Promise<T>,
	dns = new Resolver({ timeout: DNS_MS / 2, tries: 2 })
): Promise<T> {
	const timer = setTimeout(() => dns.cancel(), DNS_MS);
	try {
		return await ask(dns);
	} finally {
		clearTimeout(timer);
	}
}

/**
 * Whether DNS says anything about a host, even that it has no address. Asked
 * before a fetch from an account's own host, since fetch can't be told to
 * give up on DNS this soon.
 */
export async function dnsAnswers(host: string, dns?: Resolver): Promise<boolean> {
	// Both kinds of address, as fetch asks for both.
	const answers = await askDns(
		(d) => Promise.allSettled([d.resolve4(host), d.resolve6(host)]),
		dns
	);
	return answers.every(
		(a) => a.status === 'fulfilled' || !['ETIMEOUT', 'ECANCELLED'].includes(a.reason?.code)
	);
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Top-level domains that never name a public host. */
const PRIVATE_TLDS = new Set([
	'local',
	'localhost',
	'internal',
	'arpa',
	'test',
	'invalid',
	'example',
	'lan',
	'home'
]);

/**
 * Whether a name is shaped like a public host's: no IP addresses, no port or
 * path, no names only a local network has.
 */
export function publicHost(name: string): boolean {
	if (name.length > 253) return false;
	if (!/^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])?$/.test(name))
		return false;
	return !PRIVATE_TLDS.has(name.slice(name.lastIndexOf('.') + 1));
}

/** The address of a DID's document, or null for a kind of DID or a host the consumer doesn't read. */
export function didDocUrl(did: string, plc = 'https://plc.directory'): string | null {
	if (did.startsWith('did:plc:')) return `${plc}/${did}`;
	if (did.startsWith('did:web:')) {
		let host: string;
		try {
			host = decodeURIComponent(did.slice('did:web:'.length)).toLowerCase();
		} catch {
			return null;
		}
		// atproto has no did:web with a path, nor one with a port outside localhost.
		return publicHost(host) ? `https://${host}${DID_JSON}` : null;
	}
	return null;
}

/** An account's PDS, from its DID document: https, on a public host. */
export async function pdsOf(
	did: string,
	plc?: string,
	get: FetchJson = (url) => getJson(url, DOC)
): Promise<string | null> {
	const url = didDocUrl(did, plc);
	if (!url) return null;
	const { status, body } = await get(url);
	if (status !== 200 || !Array.isArray(body?.service)) return null;
	const service = body.service.find(
		(s: any) =>
			typeof s?.id === 'string' &&
			s.id.endsWith('#atproto_pds') &&
			typeof s.serviceEndpoint === 'string'
	);
	if (!service) return null;
	try {
		const pds = new URL(service.serviceEndpoint);
		if (pds.protocol !== 'https:' || pds.username || pds.password) return null;
		return publicHost(pds.hostname) ? pds.origin : null;
	} catch {
		return null;
	}
}

/** Handles for up to any number of accounts, from the AppView, 25 at a time. Missing accounts are left out. */
export async function handlesOf(
	dids: readonly string[],
	appview = 'https://public.api.bsky.app',
	get: FetchJson = getJson
): Promise<Map<string, string>> {
	const out = new Map<string, string>();
	for (let i = 0; i < dids.length; i += 25) {
		const q = new URLSearchParams();
		for (const did of dids.slice(i, i + 25)) q.append('actors', did);
		const { status, body } = await get(`${appview}/xrpc/app.bsky.actor.getProfiles?${q}`);
		if (status !== 200 || !Array.isArray(body?.profiles)) continue;
		for (const p of body.profiles) {
			const did = didOrNull(p?.did);
			if (did && typeof p.handle === 'string') out.set(did, p.handle);
		}
	}
	return out;
}

export type RepoRecord = { uri: string; rkey: string; value: unknown };

export class RepoError extends Error {
	status: number;
	constructor(message: string, status: number) {
		super(message);
		this.status = status;
	}
}

/** The most records read of one collection: far more than anyone follows. */
const MOST_RECORDS = 500_000;

/**
 * A collection's records from the repo, newest first, a page at a time.
 * Stops when `each` returns false for a page, or the records run out. Throws
 * when they don't: ended early, the list would pass for the whole of it, and
 * what is missing from it for undone.
 */
export async function readCollection(
	pds: string,
	did: string,
	collection: string,
	each: (page: RepoRecord[]) => boolean | void | Promise<boolean | void>,
	get: FetchJson = (url) => getJson(url, REPO)
): Promise<number> {
	let cursor: string | undefined;
	let read = 0;
	let listed = 0;
	for (;;) {
		const q = new URLSearchParams({ repo: did, collection, limit: '100' });
		if (cursor) q.set('cursor', cursor);
		let { status, body } = await get(`${pds}/xrpc/com.atproto.repo.listRecords?${q}`);
		if (status !== 200) {
			throw new RepoError(
				`${collection}: ${status} ${body?.error ?? ''} ${body?.message ?? ''}`.trim(),
				status
			);
		}
		if (!Array.isArray(body?.records))
			throw new RepoError(`${collection}: no list in the answer`, 0);
		listed += body.records.length;
		if (listed > MOST_RECORDS)
			throw new RepoError(`${collection}: more than ${MOST_RECORDS} records`, 0);
		const records: RepoRecord[] = [];
		for (const r of body.records) {
			if (typeof r?.uri !== 'string') continue;
			const rkey = r.uri.slice(r.uri.lastIndexOf('/') + 1);
			if (rkey) records.push({ uri: r.uri, rkey, value: r.value });
		}
		read += records.length;
		const more = await each(records);
		const next = typeof body?.cursor === 'string' ? body.cursor : undefined;
		if (more === false || !next || !body.records.length) return read;
		if (next === cursor) throw new RepoError(`${collection}: the same cursor twice`, 0);
		cursor = next;
		// Let go before the next is asked for: every lane would hold a page while it waits.
		body = null;
		records.length = 0;
	}
}

/** Run `fn` over `items`, `n` at a time. */
export async function pool<T>(
	items: readonly T[],
	n: number,
	fn: (item: T, i: number) => Promise<void>
) {
	let next = 0;
	const workers = Array.from({ length: Math.max(1, Math.min(n, items.length)) }, async () => {
		while (next < items.length) {
			const i = next++;
			await fn(items[i], i);
		}
	});
	await Promise.all(workers);
}
