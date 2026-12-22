/**
 * Aturi's client declaration (`to.aturi.client.declaration`, key `self`): a
 * public record in a person's own repo that says which app they open each kind
 * of atproto link in, for any app to read. This site reads the signed-in
 * person's, to open their Bluesky links in the app they declared when they
 * haven't picked one here, and publishes one when they ask it to
 * (./declaration.svelte.ts).
 *
 * Publishing only ever changes what the record says for Bluesky links
 * (`bluesky-social`). Anything else in it, a kind of link this site has never
 * heard of included, is written back as it was: it isn't this site's to change.
 */

import { DECLARATION } from '#lib/atproto/config.ts';
import { own, XrpcError, type Fetcher } from '#lib/atproto/xrpc.ts';
import { isObject } from '#lib/data/json.ts';
import { declaredName } from './clients.ts';
import {
	parsePreferredClients,
	type ClientPreference,
	type DeclaredClient,
	type PreferredClientsRecord
} from './preferred-clients.ts';

/** The kind of link this site declares for: Bluesky posts, profiles and lists. */
export const BLUESKY = 'bluesky-social';

/** The most entries the lexicon allows. */
const MAX_PREFERENCES = 32;

/** A declaration as read: what it says, the record as it was written, and its version. */
export type Read = {
	record: PreferredClientsRecord | null;
	raw: Record<string, unknown> | null;
	cid: string | null;
};

/** What a declaration says for Bluesky links: the first entry for them, as the lexicon says to take. */
export function blueskyEntry(record: PreferredClientsRecord | null): ClientPreference | null {
	return record?.preferences.find((p) => p.category === BLUESKY) ?? null;
}

/** What an entry declares, in words: "Blacksky", or "Mu, with Blacksky on phones and tablets". */
export function describeEntry(entry: ClientPreference): string {
	const devices = [
		entry.mobile && `${declaredName(entry.mobile)} on phones and tablets`,
		entry.desktop && `${declaredName(entry.desktop)} on computers`
	].filter(Boolean);
	const any = entry.client ? declaredName(entry.client) : null;
	if (!devices.length) return any ?? '';
	return any ? `${any}, with ${devices.join(' and ')}` : devices.join(' and ');
}

export const splits = (entry: ClientPreference | null) => !!(entry?.mobile || entry?.desktop);

/** Whether a declaration already names this catalog app for Bluesky links, on every device. */
export function declares(record: PreferredClientsRecord | null, waypoint: string): boolean {
	const entry = blueskyEntry(record);
	return !!entry && !splits(entry) && entry.client?.waypoint === waypoint;
}

/**
 * The record to write: the one there, as it was written and not as parsed, so
 * that every other entry and field is kept, with `client` as the app for
 * Bluesky links on every device.
 */
export function withBlueskyClient(
	raw: unknown,
	client: DeclaredClient,
	now = Date.now()
): Record<string, unknown> {
	const base = isObject(raw) && (raw.$type === undefined || raw.$type === DECLARATION) ? raw : {};
	const before = Array.isArray(base.preferences) ? base.preferences.filter(isObject) : [];
	const at = before.findIndex((p) => p.category === BLUESKY);
	const others = before.filter((p) => p.category !== BLUESKY);
	const entry = { category: BLUESKY, client };
	const preferences =
		at === -1
			? [...others.slice(0, MAX_PREFERENCES - 1), entry]
			: [...others.slice(0, at), entry, ...others.slice(at)].slice(0, MAX_PREFERENCES);
	return {
		...base,
		$type: DECLARATION,
		preferences,
		updatedAt: new Date(now).toISOString()
	};
}

/** Read someone's declaration from their own server. Nothing there reads as null throughout. */
export async function readDeclaration(session: Fetcher, did: string): Promise<Read> {
	try {
		const got = await own<{ value?: unknown; cid?: string }>(
			session,
			'com.atproto.repo.getRecord',
			{
				query: { repo: did, collection: DECLARATION, rkey: 'self' }
			}
		);
		const raw = isObject(got?.value) ? got.value : null;
		return { record: parsePreferredClients(raw), raw, cid: got?.cid ?? null };
	} catch (e) {
		if (e instanceof XrpcError && e.error === 'RecordNotFound') {
			return { record: null, raw: null, cid: null };
		}
		throw e;
	}
}

/**
 * Publish `client` as the app someone opens Bluesky links in: read what is
 * there, change only that, and write it back only if nobody else changed it
 * meanwhile (`swapRecord`). If someone did, read again and try once more.
 */
export async function publishBlueskyClient(
	session: Fetcher,
	did: string,
	client: DeclaredClient,
	now = Date.now()
): Promise<Read> {
	for (let attempt = 0; ; attempt++) {
		const before = await readDeclaration(session, did);
		const record = withBlueskyClient(before.raw, client, now);
		try {
			const put = await own<{ cid?: string }>(session, 'com.atproto.repo.putRecord', {
				body: {
					repo: did,
					collection: DECLARATION,
					rkey: 'self',
					record,
					...(before.cid ? { swapRecord: before.cid } : {})
				}
			});
			return { record: parsePreferredClients(record), raw: record, cid: put?.cid ?? null };
		} catch (e) {
			if (attempt === 0 && e instanceof XrpcError && e.error === 'InvalidSwap') continue;
			throw e;
		}
	}
}
