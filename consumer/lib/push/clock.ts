/**
 * Push notifications, on the consumer's clock (docs/push.md):
 *
 * - every few seconds, checks the proofs browsers have handed in, and ties
 *   each device to the account that signed it;
 * - every quarter minute, asks simcluster.push_events() for replies, quotes,
 *   mentions and follows by the cluster's accounts that someone's device
 *   wants, and sends them;
 * - every minute, reads each announcer's announcements from their own
 *   server, and sends any new one to every device that wants them.
 *
 * Like Crossings it is optional. Without 004_push.sql the functions are
 * missing, the Data API answers 404, and the clock says so once and asks
 * again hourly. Without VAPID keys in consumer/.env it says so once and
 * does nothing, since nothing it sent could be read.
 */

import { PUSH_AUDIENCE, REGISTER_METHOD } from './names.ts';
import type { Log } from '../log.ts';
import { getJson, pdsOf, type FetchJson } from '../net.ts';
import { StoreError, type Store } from '../store.ts';
import {
	ANNOUNCEMENT,
	announcementMessage,
	eventMessage,
	freshAnnouncements,
	postUri,
	type EventRow
} from './messages.ts';
import { checkProof, signingKey, type ProofOptions } from './proof.ts';
import { sendPush, type Sent, type Subscription, type VapidKeys } from './webpush.ts';

/** How long to wait before asking again for a schema that didn't have 004. */
export const MISSING_RETRY_MS = 60 * 60_000;
/** Devices sent to at once. */
const SENDING = 10;
/** How long an announcer's server address is kept. */
const PDS_MS = 60 * 60_000;

export type PushOptions = {
	vapid: VapidKeys | null;
	subject: string;
	announcers: readonly string[];
	plc: string;
	appview: string;
	get?: FetchJson;
	fetch?: typeof fetch;
	proof?: Partial<ProofOptions>;
};

type Store_ = Pick<Store, 'rpc' | 'select' | 'selectAll'>;

/** Run `work` on each item, a few at a time, keeping the answers in order. */
async function lanes<T, R>(
	items: T[],
	work: (item: T) => Promise<R>,
	width = SENDING
): Promise<R[]> {
	const out: R[] = new Array(items.length);
	let next = 0;
	await Promise.all(
		Array.from({ length: Math.min(width, items.length) }, async () => {
			while (next < items.length) {
				const i = next++;
				out[i] = await work(items[i]);
			}
		})
	);
	return out;
}

const quoted = (dids: string[]) => `(${dids.map((d) => `"${d.replace(/"/g, '')}"`).join(',')})`;

export class PushClock {
	#store: Store_;
	#log: Log;
	#options: PushOptions;
	#get: FetchJson;
	/** When the schema was last found without 004, or null while it has it. */
	#missingAt: number | null = null;
	#saidNoKeys = false;
	#pds = new Map<string, { url: string | null; at: number }>();

	constructor(store: Store_, log: Log, options: PushOptions) {
		this.#store = store;
		this.#log = log;
		this.#options = options;
		this.#get = options.get ?? getJson;
	}

	/** Whether to do anything now: keys are set, and the schema has 004 (or it is time to look again). */
	#ready(now: number): boolean {
		if (!this.#options.vapid) {
			if (!this.#saidNoKeys) {
				this.#log.info(
					'push: no VAPID keys in consumer/.env, so no notifications are sent. ' +
						'`node consumer/main.ts vapid` makes a pair (docs/push.md).'
				);
				this.#saidNoKeys = true;
			}
			return false;
		}
		return this.#missingAt === null || now - this.#missingAt >= MISSING_RETRY_MS;
	}

	/** Run one step, taking a 404 to mean the schema has no 004 yet. */
	async #step<T>(now: number, fn: () => Promise<T>): Promise<T | null> {
		if (!this.#ready(now)) return null;
		try {
			const out = await fn();
			if (this.#missingAt !== null)
				this.#log.info('push: 004_push.sql found, sending notifications');
			this.#missingAt = null;
			return out;
		} catch (e) {
			if (e instanceof StoreError && e.status === 404) {
				if (this.#missingAt === null) {
					this.#log.info(
						'push: the schema has no push tables, so no notifications are sent. ' +
							'Run consumer/sql/004_push.sql to start them; asking again hourly.'
					);
				}
				this.#missingAt = now;
				return null;
			}
			throw e;
		}
	}

	async #send(subs: Subscription[], message: object, urgency: 'normal' | 'high' = 'normal') {
		const vapid = this.#options.vapid!;
		const sent: Sent[] = await lanes(subs, (sub) =>
			sendPush(sub, message, {
				keys: vapid,
				subject: this.#options.subject,
				urgency,
				fetch: this.#options.fetch
			})
		);
		if (sent.length) {
			await this.#store.rpc('push_results', {
				p_results: sent.map(({ endpoint, ok, gone }) => ({ endpoint, ok, gone }))
			});
		}
		return sent;
	}

	/** Proofs browsers have handed in: check each, and tie the device to the account that signed it. */
	proofs(now = Date.now()) {
		return this.#step(now, async () => {
			const waiting = await this.#store.select<{ endpoint: string; proof: string }>(
				'push_subscriptions?select=endpoint,proof&proof=not.is.null&order=updated_at&limit=50'
			);
			if (!waiting.length) return 0;
			const results = await lanes(waiting, async ({ endpoint, proof }) => {
				const checked = await checkProof(proof, {
					audience: PUSH_AUDIENCE,
					method: REGISTER_METHOD,
					keyOf: (did) => signingKey(did, this.#options.plc, this.#get),
					...this.#options.proof
				});
				return { endpoint, proof, ...checked };
			});
			const n = await this.#store.rpc<number>('push_checked', { p_results: results });
			const tied = results.filter((r) => 'did' in r).length;
			this.#log.info(`push: ${results.length} proofs checked, ${tied} taken, ${n} devices updated`);
			return n;
		});
	}

	/** Replies, quotes, mentions and follows by the cluster's accounts, for the devices that want them. */
	events(now = Date.now()) {
		return this.#step(now, async () => {
			const rows = (await this.#store.rpc<EventRow[]>('push_events', { p_minutes: 15 })) ?? [];
			if (!rows.length) return 0;
			const words = await this.#words(rows.map(postUri).filter((u): u is string => !!u));
			const told = [...new Set(rows.map((r) => r.told))];
			const subs = await this.#store.selectAll<Subscription & { did: string }>(
				`push_subscriptions?select=endpoint,p256dh,auth,did&kinds=cs.{bluesky}&did=in.${quoted(told)}`
			);
			let n = 0;
			for (const row of rows) {
				const uri = postUri(row);
				const message = eventMessage(row, uri ? words.get(uri) : undefined);
				const theirs = subs.filter((s) => s.did === row.told);
				if (!message || !theirs.length) continue;
				const sent = await this.#send(theirs, message);
				n += sent.filter((s) => s.ok).length;
			}
			this.#log.info(`push: ${rows.length} Bluesky notifications, ${n} sends taken`);
			return n;
		});
	}

	/** New announcements, for every device that wants them. */
	announcements(now = Date.now()) {
		return this.#step(now, async () => {
			let n = 0;
			for (const did of this.#options.announcers) {
				const pds = await this.#pdsOf(did, now);
				if (!pds) continue;
				const url = `${pds}/xrpc/com.atproto.repo.listRecords?repo=${encodeURIComponent(did)}&collection=${ANNOUNCEMENT}&limit=20`;
				const { status, body } = await this.#get(url);
				if (status !== 200) {
					this.#log.warn(`push: announcements from ${did}: ${status}`);
					continue;
				}
				const fresh = freshAnnouncements(did, body, now);
				if (!fresh.length) continue;
				const claimed = new Set(
					await this.#store.rpc<string[]>('push_claim', {
						p_keys: fresh.map((a) => `announcement:${a.uri}`)
					})
				);
				const due = fresh.filter((a) => claimed.has(`announcement:${a.uri}`));
				if (!due.length) continue;
				const subs = await this.#store.selectAll<Subscription>(
					'push_subscriptions?select=endpoint,p256dh,auth&kinds=cs.{announcements}'
				);
				for (const a of due.sort((x, y) => x.at - y.at)) {
					const sent = await this.#send(subs, announcementMessage(a), 'high');
					const ok = sent.filter((s) => s.ok).length;
					n += ok;
					this.#log.info(`push: announcement ${a.uri} sent to ${ok} of ${subs.length} devices`);
				}
			}
			return n;
		});
	}

	async #pdsOf(did: string, now: number): Promise<string | null> {
		const kept = this.#pds.get(did);
		if (kept && now - kept.at < PDS_MS) return kept.url;
		const url = await pdsOf(did, this.#options.plc, this.#get);
		this.#pds.set(did, { url, at: now });
		return url;
	}

	/** The words of public posts, from Bluesky's AppView, 25 at a time. What can't be read is left out. */
	async #words(uris: string[]): Promise<Map<string, string>> {
		const out = new Map<string, string>();
		const unique = [...new Set(uris)];
		for (let i = 0; i < unique.length; i += 25) {
			const query = unique
				.slice(i, i + 25)
				.map((u) => `uris=${encodeURIComponent(u)}`)
				.join('&');
			const { status, body } = await this.#get(
				`${this.#options.appview}/xrpc/app.bsky.feed.getPosts?${query}`
			);
			if (status !== 200 || !Array.isArray(body?.posts)) continue;
			for (const post of body.posts) {
				const text = post?.record?.text;
				if (typeof post?.uri === 'string' && typeof text === 'string' && text)
					out.set(post.uri, text);
			}
		}
		return out;
	}
}
