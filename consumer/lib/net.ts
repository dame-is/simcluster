/**
 * Reading the public network: where an account's repo lives (its DID
 * document), its handle (Bluesky's public AppView, which checks handles
 * both ways), and a collection of records from the repo itself.
 */

import { didOrNull } from './parse.ts';

export type FetchJson = (url: string) => Promise<{ status: number; body: any; headers: Headers }>;

/** A JSON GET that waits out 429s and retries server errors a few times. */
export const getJson: FetchJson = async (url) => {
	for (let attempt = 0; ; attempt++) {
		let res: Response;
		try {
			res = await fetch(url, {
				headers: { Accept: 'application/json' },
				signal: AbortSignal.timeout(30_000)
			});
		} catch (e) {
			if (attempt < 3) {
				await sleep(1000 * 2 ** attempt);
				continue;
			}
			return {
				status: 0,
				body: { error: String((e as Error)?.message ?? e) },
				headers: new Headers()
			};
		}
		if ((res.status === 429 || res.status >= 500) && attempt < 4) {
			const reset = Number(res.headers.get('ratelimit-reset')) * 1000;
			const after = Number(res.headers.get('retry-after')) * 1000;
			const wait =
				Number.isFinite(reset) && reset > Date.now()
					? Math.min(reset - Date.now() + 500, 5 * 60_000)
					: Number.isFinite(after) && after > 0
						? after
						: 1000 * 2 ** attempt;
			await sleep(wait);
			continue;
		}
		let body: any = null;
		try {
			body = await res.json();
		} catch {
			body = null;
		}
		return { status: res.status, body, headers: res.headers };
	}
};

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The address of a DID's document. */
export function didDocUrl(did: string, plc = 'https://plc.directory'): string | null {
	if (did.startsWith('did:plc:')) return `${plc}/${did}`;
	if (did.startsWith('did:web:')) {
		const host = decodeURIComponent(did.slice('did:web:'.length).split(':')[0]);
		return `https://${host}/.well-known/did.json`;
	}
	return null;
}

/** An account's PDS, from its DID document. */
export async function pdsOf(
	did: string,
	plc?: string,
	get: FetchJson = getJson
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
	return service ? String(service.serviceEndpoint).replace(/\/+$/, '') : null;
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

/**
 * A collection's records from the repo, newest first, a page at a time.
 * Stops when `each` returns false for a page, or the records run out.
 */
export async function readCollection(
	pds: string,
	did: string,
	collection: string,
	each: (page: RepoRecord[]) => boolean | void | Promise<boolean | void>,
	get: FetchJson = getJson
): Promise<number> {
	let cursor: string | undefined;
	let read = 0;
	for (;;) {
		const q = new URLSearchParams({ repo: did, collection, limit: '100' });
		if (cursor) q.set('cursor', cursor);
		const { status, body } = await get(`${pds}/xrpc/com.atproto.repo.listRecords?${q}`);
		if (status !== 200) {
			throw new RepoError(
				`${collection}: ${status} ${body?.error ?? ''} ${body?.message ?? ''}`.trim(),
				status
			);
		}
		const records: RepoRecord[] = [];
		for (const r of Array.isArray(body?.records) ? body.records : []) {
			if (typeof r?.uri !== 'string') continue;
			const rkey = r.uri.slice(r.uri.lastIndexOf('/') + 1);
			if (rkey) records.push({ uri: r.uri, rkey, value: r.value });
		}
		read += records.length;
		const more = await each(records);
		cursor = typeof body?.cursor === 'string' ? body.cursor : undefined;
		if (more === false || !cursor || !records.length) return read;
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
