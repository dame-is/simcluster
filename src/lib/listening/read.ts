/**
 * Where the listening room's records are read from. Everything here is
 * public and read signed out:
 *
 *   - which accounts have written a kind of record at all, from the
 *     relay's collection index (`com.atproto.sync.listReposByCollection`),
 *     one call per kind for the whole network, kept to the Directory's
 *     accounts here;
 *   - where each of those accounts lives, and its "now playing" record,
 *     from Slingshot (slingshot.microcosm.blue), microcosm's cache of
 *     identities and records, with the account's own host to fall back on;
 *   - the plays themselves, page by page from each account's own host
 *     (`com.atproto.repo.listRecords`), which Slingshot does not do.
 */

import { tidTime } from './plays.ts';

/** The relays that answer which accounts hold a collection, tried in turn. */
const RELAYS = ['https://bsky.network', 'https://relay1.us-east.bsky.network'];
const SLINGSHOT = 'https://slingshot.microcosm.blue';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = Record<string, any>;

export type RawRecord = { uri: string; value: unknown };

class Missing extends Error {}

async function getJson(url: string, signal?: AbortSignal): Promise<Json> {
	const res = await fetch(url, { signal });
	if (res.status === 404 || res.status === 400) {
		// listRecords and getRecord answer 400 for a record or repo that isn't there.
		const body = await res.json().catch(() => ({}));
		if (res.status === 404 || /NotFound|RecordNotFound|RepoNotFound/.test(String(body?.error)))
			throw new Missing(String(res.status));
	}
	if (!res.ok) throw new Error(String(res.status));
	return res.json();
}

/** Run tasks with no more than `lanes` at once, in the order given. */
export async function pool<T>(items: readonly T[], lanes: number, run: (item: T) => Promise<void>) {
	let next = 0;
	const worker = async () => {
		while (next < items.length) {
			const item = items[next++];
			await run(item).catch(() => {});
		}
	};
	await Promise.all(Array.from({ length: Math.min(lanes, items.length) }, worker));
}

/** Every account on the network that has written a record in `collection`. */
export async function reposWith(collection: string): Promise<Set<string>> {
	let lastError: unknown;
	for (const relay of RELAYS) {
		try {
			const out = new Set<string>();
			let cursor: string | undefined;
			for (let page = 0; page < 20; page++) {
				const params = new URLSearchParams({ collection, limit: '2000' });
				if (cursor) params.set('cursor', cursor);
				const body = await getJson(
					`${relay}/xrpc/com.atproto.sync.listReposByCollection?${params}`
				);
				for (const repo of body.repos ?? []) if (typeof repo?.did === 'string') out.add(repo.did);
				cursor = typeof body.cursor === 'string' && body.cursor ? body.cursor : undefined;
				if (!cursor) break;
			}
			return out;
		} catch (error) {
			lastError = error;
		}
	}
	throw lastError instanceof Error ? lastError : new Error('The relays could not be reached.');
}

const hosts = new Map<string, Promise<string>>();

/** Where an account's records are kept: its host's address. */
export function hostOf(did: string): Promise<string> {
	let pending = hosts.get(did);
	if (!pending) {
		pending = resolveHost(did);
		hosts.set(did, pending);
		pending.catch(() => hosts.delete(did));
	}
	return pending;
}

async function resolveHost(did: string): Promise<string> {
	try {
		const mini = await getJson(
			`${SLINGSHOT}/xrpc/com.bad-example.identity.resolveMiniDoc?identifier=${encodeURIComponent(did)}`
		);
		if (typeof mini.pds === 'string' && mini.pds.startsWith('https://')) return mini.pds;
	} catch {
		// Ask the DID's own directory instead.
	}
	const doc = did.startsWith('did:web:')
		? await getJson(`https://${did.slice('did:web:'.length)}/.well-known/did.json`)
		: await getJson(`https://plc.directory/${did}`);
	const service = (doc.service ?? []).find(
		(s: Json) => s?.id === '#atproto_pds' || String(s?.id).endsWith('#atproto_pds')
	);
	const endpoint = service?.serviceEndpoint;
	if (typeof endpoint !== 'string' || !endpoint.startsWith('https://'))
		throw new Error('No host for this account.');
	return endpoint.replace(/\/$/, '');
}

/** One record, through Slingshot, or from the account's host if Slingshot can't say. Null when there is none. */
export async function getRecord(
	did: string,
	collection: string,
	rkey: string
): Promise<RawRecord | null> {
	const params = new URLSearchParams({ repo: did, collection, rkey });
	try {
		const body = await getJson(`${SLINGSHOT}/xrpc/com.atproto.repo.getRecord?${params}`);
		return { uri: String(body.uri), value: body.value };
	} catch (error) {
		if (error instanceof Missing) return null;
	}
	try {
		const host = await hostOf(did);
		const body = await getJson(`${host}/xrpc/com.atproto.repo.getRecord?${params}`);
		return { uri: String(body.uri), value: body.value };
	} catch (error) {
		if (error instanceof Missing) return null;
		throw error;
	}
}

/** One page of an account's records in a collection, newest first. */
export async function listPage(
	host: string,
	did: string,
	collection: string,
	cursor: string | undefined,
	limit = 100
): Promise<{ records: RawRecord[]; cursor: string | undefined }> {
	const params = new URLSearchParams({ repo: did, collection, limit: String(limit) });
	if (cursor) params.set('cursor', cursor);
	try {
		const body = await getJson(`${host}/xrpc/com.atproto.repo.listRecords?${params}`);
		const records = Array.isArray(body.records)
			? body.records
					.filter((r: Json) => typeof r?.uri === 'string')
					.map((r: Json) => ({ uri: r.uri as string, value: r.value }))
			: [];
		return {
			records,
			cursor:
				typeof body.cursor === 'string' && body.cursor && records.length ? body.cursor : undefined
		};
	} catch (error) {
		if (error instanceof Missing) return { records: [], cursor: undefined };
		throw error;
	}
}

/**
 * Whether a page reaches back past `from`. Records are listed by key, and a
 * play's key is a TID made when the record was written, which is never
 * before the play itself. So once a key is older than `from`, nothing
 * further on can be a play from after it, and the account is done. (An
 * import that wrote last year's plays today sorts with today's keys; those
 * are read and then left out by when they were played.)
 */
export function reachesBack(records: readonly RawRecord[], from: number): boolean {
	const last = records.at(-1);
	if (!last) return true;
	const at = tidTime(last.uri.slice(last.uri.lastIndexOf('/') + 1));
	return at !== null && at < from;
}
