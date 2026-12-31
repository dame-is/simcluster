/**
 * The consumer: keeps the stream open for every tracked account, writes
 * what it brings to Supabase in batches, and does the rest on a clock: the
 * roll-ups (simcluster.tick), closeness (simcluster.closeness_tick),
 * Crossings (crossings.ts), push notifications (push/clock.ts), Bluesky
 * messages (dm/clock.ts), the labeler's joins and leaves, and everyone's
 * follows and blocks once a day.
 *
 * The cursor. Each batch carries the Jetstream time up to which every lane
 * is stored. After a restart, every lane starts a few seconds before that,
 * so nothing is missed and what comes twice is stored once.
 */

import { readFileSync } from 'node:fs';
import { graphPass, rollUpBackfill } from './backfill.ts';
import { matcher } from './collections.ts';
import type { Config } from './config.ts';
import { CrossingsClock } from './crossings.ts';
import { Stream } from './jetstream.ts';
import type { Log } from './log.ts';
import { labelerEndpoint, readLabels } from './members.ts';
import { handlesOf, pdsOf } from './net.ts';
import type { Message, Row } from './parse.ts';
import { MessageClock } from './dm/clock.ts';
import { PushClock } from './push/clock.ts';
import { seedRows } from './seed.ts';
import { retry, StoreError, type Store } from './store.ts';

export const VERSION = '2026-12-31';

const BATCH = 500;
/** With this many rows waiting (Supabase unreachable for a long while), the stream is let go and picked up again from the cursor. */
const MOST_WAITING = 100_000;
/** How far before the stored cursor the stream picks up again. */
const RESUME_OVERLAP_US = 5_000_000;

const FLUSH_MS = 1000;
const TICK_MS = 60_000;
const LABELS_MS = 2 * 60_000;
const FULL_LABELS_MS = 6 * 60 * 60_000;
const IDENTITY_MS = 30_000;
const GRAPH_CHECK_MS = 10 * 60_000;
const PUSH_PROOFS_MS = 5_000;
/** Relays from the rooms: a mention should arrive while it still matters. */
const PUSH_RELAYS_MS = 3_000;
const PUSH_EVENTS_MS = 15_000;
const PUSH_ANNOUNCEMENTS_MS = 60_000;
const PUSH_NEWS_MS = 60_000;
/** Someone is on the site waiting for the answer. */
const MESSAGE_ASKS_MS = 3_000;
const MESSAGE_SEND_MS = 5_000;
/** Bluesky's chat can't be listened to, only asked: a STOP is answered within a minute. */
const MESSAGE_INBOX_MS = 60_000;

type Waiting = { row: Row; lane: number; generation: number; us: number };
type Status = {
	cursor_us: number | null;
	graph_read_at: string | null;
	labels_cursor: string | null;
};

export class Consumer {
	#config: Config;
	#store: Store;
	#log: Log;
	#stream: Stream;
	#tracked: string[] = [];
	#waiting: Waiting[] = [];
	#accounts = new Map<string, { did: string; active: boolean; status: string | null }>();
	#identities = new Set<string>();
	#cursorUs = 0;
	#flushing = false;
	#paused = false;
	#graphBusy = false;
	#graphTried = 0;
	#labeler: string | null = null;
	#labelsCursor: string | null = null;
	#timers: ReturnType<typeof setInterval>[] = [];
	#stopping = false;
	#wants: (collection: string) => boolean;
	#crossings: CrossingsClock;
	#push: PushClock;
	#messages: MessageClock;

	constructor(config: Config, store: Store, log: Log) {
		this.#config = config;
		this.#store = store;
		this.#log = log;
		this.#wants = matcher(config.collections);
		this.#crossings = new CrossingsClock(store, log);
		this.#messages = new MessageClock(store, log, {
			sender: config.sender,
			plc: config.plc,
			check: (token, method, now) => this.#push.check(token, method, now)
		});
		this.#push = new PushClock(store, log, {
			announced: (due) => this.#messages.announced(due),
			vapid: config.vapid,
			subject: config.vapidSubject,
			announcers: config.announcers,
			plc: config.plc,
			appview: config.appview
		});
		this.#stream = new Stream({
			hosts: config.hosts,
			collections: config.collections,
			log,
			onMessage: (m, lane, generation) => this.#take(m, lane, generation),
			onGap: (from, to) => this.#gap(from, to)
		});
	}

	async run() {
		const status = await this.#status();
		this.#labelsCursor = status.labels_cursor;

		const count = (await this.#store.select<{ did: string }>('accounts?select=did&limit=1')).length;
		if (!count) await seed(this.#store, this.#log, this.#config.graphFile);

		await this.#readLabels(true);
		await this.#loadTracked();
		void this.#refreshMissing();

		const fromUs = status.cursor_us
			? Number(status.cursor_us) - RESUME_OVERLAP_US
			: (Date.now() - this.#config.startHours * 60 * 60 * 1000) * 1000;
		this.#cursorUs = status.cursor_us ? Number(status.cursor_us) : fromUs;
		this.#stream.start(this.#tracked, fromUs);
		await this.#report(true);

		this.#every(FLUSH_MS, () => this.#flush());
		this.#every(TICK_MS, () => this.#tick());
		this.#every(TICK_MS, () => this.#closeness());
		this.#every(TICK_MS, () => this.#crossings.tick());
		this.#every(PUSH_PROOFS_MS, () => this.#push.proofs());
		this.#every(PUSH_EVENTS_MS, () => this.#push.events());
		this.#every(PUSH_ANNOUNCEMENTS_MS, () => this.#push.announcements());
		this.#every(PUSH_RELAYS_MS, () => this.#push.relays());
		this.#every(PUSH_NEWS_MS, () => this.#push.news());
		this.#every(MESSAGE_ASKS_MS, () => this.#messages.asks());
		this.#every(MESSAGE_SEND_MS, () => this.#messages.send());
		this.#every(MESSAGE_INBOX_MS, () => this.#messages.inbox());
		this.#every(LABELS_MS, () => this.#readLabels(false));
		this.#every(FULL_LABELS_MS, () => this.#readLabels(true));
		this.#every(IDENTITY_MS, () => this.#refreshIdentities());
		this.#every(GRAPH_CHECK_MS, () => this.#maybeReadGraph());

		if (!status.graph_read_at) void this.#readGraph('backfill');
	}

	async stop() {
		if (this.#stopping) return;
		this.#stopping = true;
		for (const t of this.#timers) clearInterval(t);
		this.#stream.stop();
		this.#log.info(`stopping: writing the last ${this.#waiting.length} rows`);
		try {
			await this.#flush();
		} catch (e) {
			this.#log.error(`stopping: ${errorText(e)}`);
		}
	}

	#every(ms: number, fn: () => Promise<unknown> | unknown) {
		let busy = false;
		const t = setInterval(async () => {
			if (busy || this.#stopping) return;
			busy = true;
			try {
				await fn();
			} catch (e) {
				this.#log.error(errorText(e));
			} finally {
				busy = false;
			}
		}, ms);
		this.#timers.push(t);
	}

	async #status(): Promise<Status> {
		try {
			const [row] = await this.#store.select<Status>(
				'status?select=cursor_us,graph_read_at,labels_cursor'
			);
			if (!row) throw new Error('simcluster.status has no row: was 001_simcluster.sql run whole?');
			return row;
		} catch (e) {
			if (e instanceof StoreError && (e.status === 406 || e.status === 404)) {
				throw new Error(
					`Supabase doesn't serve the ${this.#config.schema} schema. Add it to the exposed schemas ` +
						`(Project Settings, Data API) and check consumer/sql/001_simcluster.sql has been run. (${e.message})`
				);
			}
			throw e;
		}
	}

	async #loadTracked() {
		const rows = await this.#store.selectAll<{ did: string }>('accounts?select=did&order=did');
		const next = rows.map((r) => r.did);
		const changed =
			next.length !== this.#tracked.length || next.some((d, i) => d !== this.#tracked[i]);
		this.#tracked = next;
		return changed;
	}

	#take(message: Message, lane: number, generation: number) {
		switch (message.type) {
			case 'commit':
				// Jetstream sends only the collections asked for; this is in case it doesn't.
				if (!this.#wants(message.row.collection)) break;
				// An old record sent again (an imported archive, a moved repo) is
				// stored only if it is a follow or block, for the graph.
				if (message.row.late && message.row.kind !== 'follow' && message.row.kind !== 'block')
					break;
				this.#waiting.push({ row: message.row, lane, generation, us: message.us });
				if (this.#waiting.length >= MOST_WAITING && !this.#paused) {
					this.#paused = true;
					this.#stream.stop();
					// Expected while replaying hours of backlog: Jetstream sends faster than one writer stores.
					this.#log.info(
						`${MOST_WAITING} rows waiting to be written: closing the stream until they are`
					);
				}
				break;
			case 'account':
				this.#accounts.set(message.did, {
					did: message.did,
					active: message.active,
					status: message.status
				});
				break;
			case 'identity':
				this.#identities.add(message.did);
				break;
		}
	}

	async #flush() {
		if (this.#flushing) return;
		this.#flushing = true;
		try {
			while (this.#waiting.length || this.#accounts.size) {
				const generation = this.#stream.generation;
				const batch = this.#waiting.slice(0, BATCH);
				const accounts = [...this.#accounts.values()];
				// The cursor, if this batch is stored: per lane, the latest time
				// it has seen, or just before its oldest row still waiting.
				const firstLeft = new Map<number, number>();
				for (let i = batch.length; i < this.#waiting.length; i++) {
					const w = this.#waiting[i];
					if (w.generation === generation && !firstLeft.has(w.lane)) firstLeft.set(w.lane, w.us);
				}
				// While paused the lanes are closed, but they still know how far
				// they got, and every row they sent is in #waiting: the cursor can
				// move on as those rows are written.
				const times = this.#stream.lastTimes();
				const cursor = !times.length
					? this.#cursorUs
					: Math.max(
							this.#cursorUs,
							Math.min(
								...times.map((t, i) => (firstLeft.has(i) ? Math.min(t, firstLeft.get(i)! - 1) : t))
							)
						);
				const seen =
					this.#waiting.length > batch.length || this.#paused
						? cursor
						: Math.max(cursor, this.#stream.seenUs());

				const stored = await retry(
					() =>
						this.#store.rpc<number>('ingest', {
							p_events: batch.map((w) => w.row),
							p_cursor: Math.floor(cursor),
							p_seen: Math.floor(seen),
							p_accounts: accounts.length ? accounts : null
						}),
					{
						// Keep trying while running; give up soon when stopping.
						tries: this.#stopping ? 3 : 1_000_000,
						maxWaitMs: 60_000,
						onError: (e, n) => this.#log.warn(`ingest failed (${n}): ${errorText(e)}`)
					}
				);
				this.#waiting.splice(0, batch.length);
				for (const a of accounts) if (this.#accounts.get(a.did) === a) this.#accounts.delete(a.did);
				this.#cursorUs = cursor;
				this.#log.debug(
					`ingest: ${stored} of ${batch.length} stored, ${this.#waiting.length} waiting`
				);
			}
			if (this.#paused && !this.#stopping) {
				this.#paused = false;
				this.#log.info('all written: picking the stream up again');
				this.#stream.start(this.#tracked, this.#cursorUs - RESUME_OVERLAP_US);
			}
		} finally {
			this.#flushing = false;
		}
	}

	async #tick() {
		const seen = this.#waiting.length || this.#paused ? this.#cursorUs : this.#stream.seenUs();
		const out = await this.#store.rpc<Record<string, unknown>>('tick', {
			p_seen: Math.floor(seen)
		});
		if (out && (out.sampled || out.rolled || out.skipped)) {
			this.#log.info(`tick: ${JSON.stringify(out)}`);
		}
	}

	/**
	 * A day of closeness, if one is due. Not part of the tick: it reads a week
	 * of everything, and must not take the samples down with it if it fails.
	 */
	async #closeness() {
		const out = await this.#store.rpc<{ day?: string }>('closeness_tick');
		if (out?.day) this.#log.info(`closeness: ${JSON.stringify(out)}`);
	}

	#gap(fromUs: number, toUs: number) {
		const from = new Date(fromUs / 1000).toISOString();
		const to = new Date(toUs / 1000).toISOString();
		this.#log.warn(`stream: Jetstream no longer has ${from} to ${to}; noting an outage`);
		void retry(() =>
			this.#store.rpc('note_outage', {
				p_started: from,
				p_ended: to,
				p_note: 'older than Jetstream keeps'
			})
		).catch((e) => this.#log.error(`note_outage: ${errorText(e)}`));
	}

	async #readLabels(full: boolean) {
		this.#labeler ??= await labelerEndpoint(this.#config.labeler, this.#config.plc);
		const read = await readLabels(
			this.#labeler,
			this.#config.labeler,
			full ? null : this.#labelsCursor
		);
		if (!full && !read.labels.length) {
			this.#labelsCursor = read.cursor ?? this.#labelsCursor;
			return;
		}
		const out = await retry(() =>
			this.#store.rpc<{ added: number; removed: number; members: number; tracked: number }>(
				'set_labels',
				{
					p_labels: read.labels,
					p_cursor: read.cursor,
					p_full: full
				}
			)
		);
		this.#labelsCursor = read.cursor ?? this.#labelsCursor;
		if (full || out.added || out.removed) {
			this.#log.info(
				`labels: ${full ? `full read (${read.pages} pages)` : 'new labels'}: ${out.added} joined, ${out.removed} left; ${out.members} members, ${out.tracked} tracked`
			);
		}
		// A full read at start happens before the stream opens.
		if (this.#stream.laneCount && (await this.#loadTracked())) {
			this.#log.info(
				`stream: tracked accounts changed; reopening ${this.#tracked.length} accounts`
			);
			this.#stream.start(this.#tracked, this.#cursorUs - RESUME_OVERLAP_US);
			await this.#report(false);
			await this.#refreshMissing();
		}
	}

	/** Handles and hosts for accounts that have no handle (new members), and a first read of their follows and blocks. */
	async #refreshMissing() {
		const rows = await this.#store.selectAll<{ did: string; graph_read_at: string | null }>(
			'accounts?select=did,graph_read_at&handle=is.null'
		);
		if (!rows.length) return;
		await this.#refresh(rows.map((r) => r.did));
		const unread = rows.filter((r) => !r.graph_read_at).map((r) => r.did);
		if (unread.length && unread.length < 50) {
			void this.#readGraph('reconcile', unread).catch((e) => this.#log.error(errorText(e)));
		}
	}

	async #refreshIdentities() {
		if (!this.#identities.size) return;
		const dids = [...this.#identities];
		this.#identities.clear();
		await this.#refresh(dids);
	}

	async #refresh(dids: string[]) {
		const handles = await handlesOf(dids, this.#config.appview);
		const rows: { did: string; handle?: string; pds?: string }[] = [];
		for (const did of dids) {
			const pds = await pdsOf(did, this.#config.plc);
			rows.push({
				did,
				...(handles.has(did) ? { handle: handles.get(did) } : {}),
				...(pds ? { pds } : {})
			});
		}
		await retry(() => this.#store.rpc('refresh_accounts', { p_rows: rows }));
		this.#log.info(`accounts: refreshed ${rows.length} handles and hosts`);
	}

	async #maybeReadGraph() {
		const now = new Date();
		if (now.getUTCHours() < this.#config.reconcileHour) return;
		const [row] = await this.#store.select<{ graph_read_at: string | null }>(
			'status?select=graph_read_at'
		);
		const last = row?.graph_read_at ? new Date(row.graph_read_at) : null;
		const due = new Date(
			Date.UTC(
				now.getUTCFullYear(),
				now.getUTCMonth(),
				now.getUTCDate(),
				this.#config.reconcileHour
			)
		);
		// A read that fell short is tried again, but not more than every three hours.
		if ((!last || last < due) && Date.now() - this.#graphTried > 3 * 60 * 60_000)
			await this.#readGraph('reconcile');
	}

	async #readGraph(source: 'backfill' | 'reconcile', only?: string[]) {
		if (this.#graphBusy) return;
		this.#graphBusy = true;
		if (!only) this.#graphTried = Date.now();
		try {
			await graphPass({ store: this.#store, log: this.#log, config: this.#config, source, only });
			if (source === 'backfill' && !only)
				await rollUpBackfill(this.#store, this.#log, this.#config.backfillDays);
		} finally {
			this.#graphBusy = false;
		}
	}

	async #report(started: boolean) {
		await retry(() =>
			this.#store.rpc('report', {
				p_version: VERSION,
				p_lanes: this.#stream.laneCount,
				p_tracked: this.#tracked.length,
				p_started: started,
				p_collections: this.#config.collections
			})
		);
	}
}

export async function seed(store: Store, log: Log, graphFile: string) {
	const rows = seedRows(JSON.parse(readFileSync(graphFile, 'utf8')));
	const n = await retry(() => store.rpc<number>('seed_accounts', { p_rows: rows }));
	log.info(`seed: ${n} accounts from ${graphFile}`);
	return n;
}

export function errorText(e: unknown): string {
	return e instanceof Error ? e.message : String(e);
}
