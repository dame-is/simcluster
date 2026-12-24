/**
 * Push notifications, on the consumer's clock (docs/push.md): tying devices
 * to accounts, Bluesky from the cluster, announcements, relays from the
 * rooms, and which rooms have something new. consumer.ts has how often each
 * runs.
 *
 * Like Crossings it is optional. Without 004_push.sql the functions are
 * missing, the Data API answers 404, and the clock says so once and asks
 * again hourly. Without VAPID keys in consumer/.env it says so once and
 * does nothing, since nothing it sent could be read.
 */

import {
	atApple,
	PUSH_AUDIENCE,
	REGISTER_METHOD,
	RELAY_METHOD,
	digestEvery,
	wanted,
	type PushMessage
} from './names.ts';
import type { Log } from '../log.ts';
import { getJson, pdsOf, REPO, sleep, type FetchJson } from '../net.ts';
import { StoreError, type Store } from '../store.ts';
import { verifiedHandle, type HandleDeps } from './handles.ts';
import {
	ANNOUNCEMENT,
	announcementMessage,
	declared,
	type Announcement,
	digestPush,
	eventMessage,
	freshAnnouncements,
	newsPush,
	postUri,
	relayMessage,
	type EventRow,
	type Missed,
	type RelayRow
} from './messages.ts';
import { checkProof, signingKey, UNASKED, type Checked, type ProofOptions } from './proof.ts';
import { sendPush, type Sent, type Subscription, type VapidKeys } from './webpush.ts';

/** How long to wait before asking again for a schema that didn't have 004. */
export const MISSING_RETRY_MS = 60 * 60_000;
/** Devices sent to at once. */
const SENDING = 10;
/** How long an announcer's server address is kept. */
const PDS_MS = 60 * 60_000;
/** How long a writer's handle is kept. */
const HANDLE_MS = 60 * 60_000;
/** A relay older than this (the consumer was down, say) is let go: news, not history. */
export const RELAY_STALE_MS = 10 * 60_000;
/**
 * How long a round waits for other people's servers: once for the keys its
 * proofs were signed with, and once for its writers' handles.
 */
export const ROUND_WAIT_MS = 3000;
/** How long before a key that couldn't be asked for is asked for again. */
export const ASK_AGAIN_MS = 15_000;
/**
 * How long a device's proof is left waiting while its key can't be asked for:
 * enough to ask once more, since the page that sent it looks for half a minute.
 */
export const PROOF_WAIT_MS = 20_000;
/** How long before a push that its service couldn't take just then is tried again, once. */
export const SEND_AGAIN_MS = 2000;
/** The most relays held while their keys can't be asked for. */
const MOST_HELD = 100;

export type PushOptions = {
	vapid: VapidKeys | null;
	subject: string;
	announcers: readonly string[];
	/** Told of each new announcement as it is sent, for Bluesky messages (../dm/clock.ts). */
	announced?: (due: readonly Announcement[]) => Promise<unknown>;
	plc: string;
	appview: string;
	get?: FetchJson;
	fetch?: typeof fetch;
	proof?: Partial<ProofOptions>;
	handles?: HandleDeps;
};

type Store_ = Pick<Store, 'rpc' | 'select' | 'selectAll'>;
type Relay = { id: number; proof: string; items: unknown; at: string };

/** One thing written in a room, as it is counted: where, and what sort, and not whose. */
type Wrote = { room: string; what?: string };

/** What a relay says was written. A report, or a member saying that they are here, is nothing written. */
function writesIn(items: unknown): Wrote[] {
	const all = Array.isArray(items) ? (items as ({ why?: unknown } & Wrote)[]) : [];
	return all
		.filter((item) => item?.why === 'news')
		.map(({ room, what }) => (what === undefined ? { room } : { room, what }));
}

/** What `asking` comes to, or `otherwise` when that takes longer than a round waits. */
const inTime = <T>(asking: Promise<T>, otherwise: T): Promise<T> =>
	Promise.race([asking, sleep(ROUND_WAIT_MS).then(() => otherwise)]);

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
	/** Proofs already checked, until they run out: a member's browser uses one for several writes. */
	#proofs = new Map<string, { checked: Checked; until: number }>();
	/** Relays whose writer's key couldn't be asked for yet. */
	#held: Relay[] = [];
	#handles = new Map<string, { handle: string | null; at: number }>();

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

	async #send(subs: Subscription[], message: PushMessage, urgency: 'normal' | 'high' = 'normal') {
		const vapid = this.#options.vapid!;
		const post = (sub: Subscription) =>
			sendPush(sub, atApple(sub.endpoint) ? declared(message) : message, {
				keys: vapid,
				subject: this.#options.subject,
				urgency,
				fetch: this.#options.fetch
			});
		const sent: Sent[] = await lanes(subs, post);
		// No answer, a service in trouble or one that has had enough for now: worth one more try.
		const again = sent.flatMap(({ ok, gone, status }, i) =>
			!ok && !gone && (status === 0 || status === 429 || status >= 500) ? [i] : []
		);
		if (again.length) {
			await sleep(SEND_AGAIN_MS);
			const second = await lanes(again, (i) => post(subs[i]));
			again.forEach((i, k) => (sent[i] = second[k]));
		}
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
			const waiting = await this.#store.select<{
				endpoint: string;
				proof: string;
				updated_at: string;
			}>(
				'push_subscriptions?select=endpoint,proof,updated_at&proof=not.is.null&order=updated_at&limit=50'
			);
			const made = await Promise.all(
				waiting.map(async ({ endpoint, proof, updated_at }) => {
					const checked = await this.check(proof, REGISTER_METHOD, now);
					if (!('unasked' in checked)) return { endpoint, proof, ...checked };
					// Left where it is for the next round, though not for ever.
					if (now - Date.parse(updated_at) < PROOF_WAIT_MS) return null;
					return { endpoint, proof, refused: checked.unasked };
				})
			);
			const results = made.filter((r) => r !== null);
			if (!results.length) return 0;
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
		const get: FetchJson = this.#options.get ?? ((url) => getJson(url, REPO));
		return this.#step(now, async () => {
			let n = 0;
			for (const did of this.#options.announcers) {
				const pds = await this.#pdsOf(did, now);
				if (!pds) continue;
				const url = `${pds}/xrpc/com.atproto.repo.listRecords?repo=${encodeURIComponent(did)}&collection=${ANNOUNCEMENT}&limit=20`;
				const { status, body } = await get(url);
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
				await this.#options.announced?.(due).catch((e) => {
					this.#log.warn(`push: announcements not passed on: ${(e as Error)?.message ?? e}`);
				});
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

	/** Relays from the rooms: check whose each is, and tell the people it names who want to know. */
	relays(now = Date.now()) {
		return this.#step(now, async () => {
			const taken = (await this.#store.rpc<Relay[]>('push_relays_take', { p_limit: 100 })) ?? [];
			const waiting = [...this.#held.splice(0), ...taken];
			if (!waiting.length) return 0;
			const fresh = waiting.filter((r) => now - Date.parse(r.at) <= RELAY_STALE_MS);
			const stale = waiting.length - fresh.length;
			// All at once, so that one server slow to answer doesn't hold up the rest.
			const proofs = [...new Set(fresh.map((r) => r.proof))];
			const checks = await Promise.all(proofs.map((p) => this.check(p, RELAY_METHOD, now)));
			let n = 0;
			let refused = 0;
			let told = 0;
			const wrote: Wrote[] = [];
			const due: { did: string; items: RelayRow[] }[] = [];
			for (const relay of fresh) {
				const checked = checks[proofs.indexOf(relay.proof)];
				if ('unasked' in checked && this.#held.length < MOST_HELD) {
					this.#held.push(relay);
					continue;
				}
				if (!('did' in checked)) {
					refused++;
					continue;
				}
				wrote.push(...writesIn(relay.items));
				try {
					const items =
						(await this.#store.rpc<RelayRow[]>('push_relay_claim', {
							p_sender: checked.did,
							p_items: relay.items
						})) ?? [];
					if (items.length) due.push({ did: checked.did, items });
				} catch (e) {
					// What was claimed before it still has to go out: a claim is made once.
					this.#log.warn(`push: a relay not claimed: ${(e as Error)?.message ?? e}`);
				}
			}
			const writers = [...new Set(due.map((d) => d.did))];
			const handles = await Promise.all(writers.map((did) => this.#handleOf(did, now)));
			for (const { did, items } of due) {
				try {
					const handle = handles[writers.indexOf(did)];
					const subs = await this.#devicesOf(items.map((i) => i.to));
					for (const item of items) {
						const message = relayMessage(item, handle, now);
						const theirs = subs.filter((s) => s.did === item.to && wanted(s.kinds, item.why));
						if (!message || !theirs.length) continue;
						told++;
						const sent = await this.#send(theirs, message, 'high');
						n += sent.filter((s) => s.ok).length;
					}
				} catch (e) {
					this.#log.warn(`push: a relay not sent: ${(e as Error)?.message ?? e}`);
				}
			}
			await this.#count(wrote);
			const held = this.#held.length;
			if (taken.length || held < waiting.length) {
				this.#log.info(
					`push: ${taken.length} relays from the rooms, ${told} people told, ${n} sends taken` +
						(refused ? `, ${refused} refused` : '') +
						(stale ? `, ${stale} too old` : '') +
						(held ? `, ${held} waiting for their writer’s key` : '')
				);
			}
			return n;
		});
	}

	/** Add what was written to the day's totals (docs/usage.md). Nobody waits on it, so it is tried once. */
	async #count(wrote: Wrote[]) {
		if (!wrote.length) return;
		try {
			await this.#store.rpc('site_wrote', { p_items: wrote });
		} catch (e) {
			// Without 013 there is nowhere to count it.
			if (e instanceof StoreError && e.status === 404) return;
			this.#log.warn(`push: what was written not counted: ${(e as Error)?.message ?? e}`);
		}
	}

	/** People's devices, and what each wants. */
	#devicesOf(dids: string[]) {
		return this.#store.selectAll<Subscription & { did: string; kinds: string[] }>(
			`push_subscriptions?select=endpoint,p256dh,auth,did,kinds&did=in.${quoted(dids)}`
		);
	}

	/**
	 * Rooms with something new, for the devices that want everything in them,
	 * and digests. The database has when each is due.
	 */
	news(now = Date.now()) {
		return this.#step(now, async () => {
			const due = await this.#store
				.rpc<({ did: string; rooms: string[] } & Missed)[] | null>('room_news_take', {
					p_via: 'push'
				})
				.catch((e) => {
					// Without 007 nobody can have asked for this, and the rest of the pushes go on.
					if (e instanceof StoreError && e.status === 404) return null;
					throw e;
				});
			if (!due?.length) return 0;
			const subs = await this.#devicesOf(due.map((d) => d.did));
			let n = 0;
			for (const { did, ...missed } of due) {
				for (const sub of subs.filter((s) => s.did === did)) {
					const message =
						missed.every === 'hour'
							? newsPush(
									missed.rooms.filter((room) => sub.kinds.includes(`room:${room}`)),
									missed.about,
									now
								)
							: digestEvery(sub.kinds) === missed.every
								? digestPush(missed, now)
								: null;
					if (message) n += (await this.#send([sub], message)).filter((s) => s.ok).length;
				}
			}
			this.#log.info(`push: what is new in the rooms, ${due.length} people told, ${n} sends taken`);
			return n;
		});
	}

	/**
	 * Whose a proof is. When that takes longer than a round waits it counts as
	 * not asked for yet, and the answer is there for a later round.
	 */
	async check(token: string, method: string, now: number): Promise<Checked> {
		for (const [key, kept] of this.#proofs) if (kept.until <= now) this.#proofs.delete(key);
		const key = `${method} ${token}`;
		const kept = this.#proofs.get(key);
		if (kept) return kept.checked;
		const keep = (checked: Checked, until: number) => {
			this.#proofs.set(key, { checked, until });
			return checked;
		};
		const asking = checkProof(token, {
			audience: PUSH_AUDIENCE,
			method,
			now,
			keyOf: (did) => signingKey(did, this.#options.plc, this.#options.get),
			...this.#options.proof
		}).then((checked) => {
			if ('unasked' in checked) return keep(checked, now + ASK_AGAIN_MS);
			// Kept until the token runs out, read from its own claims: a refusal for a minute.
			let until = now + 60_000;
			if ('did' in checked) {
				try {
					const exp = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()).exp;
					if (typeof exp === 'number') until = exp * 1000;
				} catch {
					// checkProof read it already; this can't fail.
				}
			}
			return keep(checked, until);
		});
		return inTime(asking, keep({ unasked: UNASKED }, now + ASK_AGAIN_MS));
	}

	/**
	 * A writer's handle, or null when it takes longer than a round waits: the
	 * push goes without it, and it is there for the next one.
	 */
	async #handleOf(did: string, now: number): Promise<string | null> {
		const kept = this.#handles.get(did);
		if (kept && now - kept.at < HANDLE_MS) return kept.handle;
		const keep = (handle: string | null) => {
			this.#handles.set(did, { handle, at: now });
			return handle;
		};
		return inTime(this.#findHandle(did).then(keep), keep(null));
	}

	/** The handle the consumer already has for a cluster account, else one checked both ways. */
	async #findHandle(did: string): Promise<string | null> {
		try {
			const known = await this.#store.select<{ handle: string | null }>(
				`accounts?select=handle&did=eq.${encodeURIComponent(did)}`
			);
			if (known[0]?.handle) return known[0].handle;
			return await verifiedHandle(did, this.#options.plc, {
				get: this.#options.get,
				...this.#options.handles
			});
		} catch (e) {
			this.#log.warn(`push: no handle for ${did}: ${(e as Error)?.message ?? e}`);
			return null;
		}
	}

	async #pdsOf(did: string, now: number): Promise<string | null> {
		const kept = this.#pds.get(did);
		if (kept && now - kept.at < PDS_MS) return kept.url;
		const url = await pdsOf(did, this.#options.plc, this.#options.get);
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
