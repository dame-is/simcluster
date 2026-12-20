/**
 * Opting out of Crossings: a public record in a person's own repo,
 * net.simcluster.optout. The consumer watches for it (consumer/lib/
 * crossings.ts and backfill.ts). While they have one, nothing they do
 * counts, and what they had already added is taken away. Deleting them all
 * opts them back in, from then on.
 *
 * Each opt-out is a new record, with its own key. The consumer keeps each
 * record's making and deleting once, by its key, so a second opt-out under
 * the same key within its week of history would go unseen until the daily
 * read.
 *
 * The record is public, like everything in a repo: anyone could see that
 * they opted out. The page says so before they press the button.
 */

import { OPTOUT } from '#lib/atproto/config.ts';
import { own, XrpcError, type Fetcher } from '#lib/atproto/xrpc.ts';

/** Whether someone is opted out, and since when when the records say. */
export type OptoutRecord = { out: boolean; since: number | null };

type Listed = { uri: string; value?: unknown };

const isObject = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

/** The most records looked through: more than anyone makes by pressing a button. */
const MOST = 500;

/** Every opt-out record someone has, from their own server. */
async function listOptouts(session: Fetcher, did: string): Promise<Listed[]> {
	const all: Listed[] = [];
	let cursor: string | undefined;
	do {
		const page = await own<{ records?: Listed[]; cursor?: string }>(
			session,
			'com.atproto.repo.listRecords',
			{ query: { repo: did, collection: OPTOUT, limit: 100, cursor } }
		);
		const records = Array.isArray(page?.records) ? page.records : [];
		all.push(...records.filter((r) => typeof r?.uri === 'string'));
		cursor = records.length && typeof page?.cursor === 'string' ? page.cursor : undefined;
	} while (cursor && all.length < MOST);
	return all;
}

const rkeyOf = (uri: string) => uri.slice(uri.lastIndexOf('/') + 1);

/** Read someone's opt-out from their own server. No record means they are in. */
export async function readOptout(session: Fetcher, did: string): Promise<OptoutRecord> {
	const records = await listOptouts(session, did);
	if (!records.length) return { out: false, since: null };
	const times = records
		.map((r) => (isObject(r.value) ? r.value.createdAt : null))
		.map((at) => (typeof at === 'string' ? Date.parse(at) : NaN))
		.filter((at) => !Number.isNaN(at));
	return { out: true, since: times.length ? Math.min(...times) : null };
}

/** The record that opts someone out. */
export const optoutRecord = (now = Date.now()) => ({
	$type: OPTOUT,
	createdAt: new Date(now).toISOString()
});

/** Opt out: make a record, unless they already have one. Their server gives it its key. */
export async function optOut(session: Fetcher, did: string, now = Date.now()) {
	if ((await listOptouts(session, did)).length) return;
	await own(session, 'com.atproto.repo.createRecord', {
		body: { repo: did, collection: OPTOUT, record: optoutRecord(now) }
	});
}

/** Opt back in: delete every opt-out record. A record already gone is not an error. */
export async function optIn(session: Fetcher, did: string) {
	for (const record of await listOptouts(session, did)) {
		try {
			await own(session, 'com.atproto.repo.deleteRecord', {
				body: { repo: did, collection: OPTOUT, rkey: rkeyOf(record.uri) }
			});
		} catch (e) {
			if (e instanceof XrpcError && e.error === 'RecordNotFound') continue;
			throw e;
		}
	}
}
