/**
 * Where the listening room's records are read from. Everything here is
 * public and read signed out:
 *
 *   - which accounts have written a kind of record at all, from the
 *     relay's collection index;
 *   - where each account lives, and its "now playing" record, from
 *     Slingshot, microcosm's cache of identities and records, with the
 *     account's DID document (src/lib/atproto/servers.ts) and its own host
 *     to fall back on;
 *   - the plays themselves, from each account's own host, since Slingshot
 *     doesn't list records.
 *
 * The Arcade reads members' scores at games made elsewhere with some of it
 * (src/lib/arcade/elsewhere.svelte.ts).
 */

import { serverOf } from '#lib/atproto/servers.ts';
import { tidTime } from './plays.ts';

/** The relays that answer which accounts hold a collection, tried in turn. */
const RELAYS = ['https://bsky.network', 'https://relay1.us-east.bsky.network'];
const SLINGSHOT = 'https://slingshot.microcosm.blue';

const TIMEOUT_MS = 20_000;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = Record<string, any>;

export type RawRecord = { uri: string; value: unknown };

class Missing extends Error {}

async function getJson(url: string): Promise<Json> {
	const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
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
		// Its DID document says too.
	}
	const pds = await serverOf(did);
	if (!pds) throw new Error('No host for this account.');
	return pds;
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

/**
 * One page of an account's records in a collection, newest first. A host that
 * says it has no such account or list gives an empty one, and an empty page is
 * the last. Not so when `strict`: the first throws, as does an answer with no
 * list in it, and an empty page can still say where the next one starts.
 */
export async function listPage(
	host: string,
	did: string,
	collection: string,
	cursor: string | undefined,
	strict = false
): Promise<{ records: RawRecord[]; cursor: string | undefined }> {
	const params = new URLSearchParams({ repo: did, collection, limit: '100' });
	if (cursor) params.set('cursor', cursor);
	try {
		const body = await getJson(`${host}/xrpc/com.atproto.repo.listRecords?${params}`);
		if (strict && !Array.isArray(body.records)) throw new Error('No list.');
		const records = Array.isArray(body.records)
			? body.records
					.filter((r: Json) => typeof r?.uri === 'string')
					.map((r: Json) => ({ uri: r.uri as string, value: r.value }))
			: [];
		return {
			records,
			cursor:
				typeof body.cursor === 'string' && body.cursor && (strict || records.length)
					? body.cursor
					: undefined
		};
	} catch (error) {
		if (error instanceof Missing && !strict) return { records: [], cursor: undefined };
		throw error;
	}
}

/** The most pages of 100 `everyPage` reads, and how long it goes on asking for another. */
const MOST_PAGES = 30;
const LONGEST_MS = 60_000;

/**
 * An account's records in a collection, a page at a time, for a list that has
 * to be read to its end: one whose keys don't go by time says nothing about
 * what is still to come. A list that can't be read to the end throws, after
 * `take` has had what there was: one that goes on too long, a host that gives
 * the same place twice or more than it was asked for, or one that says there
 * is no list, since only an account the relay says has one is asked.
 */
export async function everyPage(
	did: string,
	collection: string,
	take: (records: RawRecord[]) => void
): Promise<void> {
	const host = await hostOf(did);
	const until = Date.now() + LONGEST_MS;
	const been = new Set<string>();
	let cursor: string | undefined;
	do {
		const page: Awaited<ReturnType<typeof listPage>> = await listPage(
			host,
			did,
			collection,
			cursor,
			true
		);
		take(page.records.slice(0, 100));
		if (page.records.length > 100) break;
		// Nothing there, and nowhere further to go.
		if (!page.records.length && page.cursor === cursor) return;
		cursor = page.cursor;
		if (!cursor) return;
		if (been.has(cursor)) break;
		been.add(cursor);
	} while (been.size < MOST_PAGES && Date.now() < until);
	throw new Error('The list could not be read to its end.');
}

/**
 * Whether a page reaches back past `from`. Records are listed by key, and a
 * play's key is a TID made when the record was written, which is never
 * before the play itself. So once a key is older than `from`, nothing
 * further on can be a play from after it.
 */
export function reachesBack(records: readonly RawRecord[], from: number): boolean {
	const last = records.at(-1);
	if (!last) return true;
	const at = tidTime(last.uri.slice(last.uri.lastIndexOf('/') + 1));
	return at !== null && at < from;
}
