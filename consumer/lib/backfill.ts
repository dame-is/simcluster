/**
 * Reading accounts' repos directly, from their own PDS:
 *
 * - Every follow and block record, once a day (and when the consumer first
 *   starts). The follows and blocks of other tracked accounts go to
 *   simcluster.reconcile_graph(), which adds what the stream missed and
 *   marks gone what is no longer there. The follows of everyone else are
 *   only counted: how many members follow each outside account, which is
 *   what simcluster.orbit keeps. About 913,000 follow records in December
 *   2026, so this is the slow part: several minutes.
 *
 * - The first time, the last few days of posts, reposts and likes as well,
 *   so the timeline and the roll-ups have a week from the start instead of
 *   the day and a half Jetstream keeps.
 *
 * - Whether the account has the record that takes it out of Crossings
 *   (OPTOUT), told to simcluster.reconcile_optout(), so an opt-out the
 *   stream missed is caught within a day. Best effort: a PDS that can't
 *   list it, or a schema without consumer/sql/003_crossings.sql, leaves
 *   things as they were and never fails the account's read.
 */

import type { Config } from './config.ts';
import type { Log } from './log.ts';
import { didOrNull, BLOCK, FOLLOW, LIKE, POST, REPOST, storedRowOf, type Row } from './parse.ts';
import { pdsOf, pool, readCollection, RepoError } from './net.ts';
import { matcher, OPTOUT } from './collections.ts';
import { retry, StoreError, type Store } from './store.ts';

type Account = { did: string; pds: string | null; member: boolean };

export type GraphPassResult = {
	read: number;
	/** Accounts whose repo is deactivated, taken down or deleted: nothing to read, and not a failure. */
	gone: number;
	failed: { did: string; error: string }[];
	orbit: number;
	records: number;
};

const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export async function graphPass(opts: {
	store: Store;
	log: Log;
	config: Config;
	/** backfill: the first read, which also reads recent records. reconcile: the daily read. */
	source: 'backfill' | 'reconcile';
	/** Read only these accounts (and write no orbit). */
	only?: readonly string[];
}): Promise<GraphPassResult> {
	const { store, log, config, source } = opts;
	const accounts = await store.selectAll<Account>('accounts?select=did,pds,member&order=did');
	const tracked = new Set(accounts.map((a) => a.did));
	const members = new Set(accounts.filter((a) => a.member).map((a) => a.did));
	const todo = opts.only ? accounts.filter((a) => opts.only!.includes(a.did)) : accounts;
	const withRecords = source === 'backfill';
	const cutoff = Date.now() - config.backfillDays * 24 * 60 * 60 * 1000;
	const orbit = new Map<string, number>();
	const failed: GraphPassResult['failed'] = [];
	const noBlocks: GraphPassResult['failed'] = [];
	let read = 0;
	let gone = 0;
	let records = 0;
	const t0 = Date.now();
	const optouts = { missing: false };

	log.info(
		`graph: reading ${todo.length} accounts' follows and blocks` +
			(withRecords ? `, and their posts, reposts and likes since ${day(cutoff)}` : '')
	);

	await pool(todo, config.concurrency, async (account) => {
		try {
			const resolve = async () => {
				const found = await pdsOf(account.did, config.plc);
				if (!found) throw new Error('no PDS in its DID document');
				if (found !== account.pds)
					await retry(() =>
						store.rpc('refresh_accounts', { p_rows: [{ did: account.did, pds: found }] })
					);
				return found;
			};
			const once = async (pds: string) => {
				const graph = await readGraph(store, account, pds, tracked, source);
				await readOptout(store, log, account.did, pds, optouts);
				const recent = withRecords
					? await readRecent(store, account.did, pds, cutoff, config.collections)
					: 0;
				return { ...graph, recent };
			};
			let got: Awaited<ReturnType<typeof once>>;
			try {
				got = await once(account.pds ?? (await resolve()));
			} catch (e) {
				// The repo may have moved: look its PDS up again, once, and try
				// again only if it has. (A PDS that is down fails the same way.)
				if (!(e instanceof RepoError) || isGone(e) || account.pds === null) throw e;
				const moved = await resolve();
				if (moved === account.pds) throw e;
				got = await once(moved);
			}
			if (got.blocksFailed) noBlocks.push({ did: account.did, error: got.blocksFailed });
			if (members.has(account.did))
				for (const did of got.outside) orbit.set(did, (orbit.get(did) ?? 0) + 1);
			records += got.recent;
			read += 1;
		} catch (e) {
			// A deactivated or deleted repo hides its records; its follows are
			// left as they were rather than taken for unfollows.
			if (e instanceof RepoError && isGone(e)) gone += 1;
			else failed.push({ did: account.did, error: String((e as Error)?.message ?? e) });
		}
		const done = read + gone + failed.length;
		if (done % 50 === 0)
			log.info(`graph: ${done} of ${todo.length} in ${Math.round((Date.now() - t0) / 1000)}s`);
	});

	for (const f of noBlocks) log.warn(`graph: ${f.did}: follows read, blocks not: ${f.error}`);
	for (const f of failed.slice(0, 20)) log.warn(`graph: ${f.did}: ${f.error}`);
	if (failed.length > 20) log.warn(`graph: and ${failed.length - 20} more could not be read`);

	let orbitRows = 0;
	if (!opts.only) {
		// The orbit and closeness are only as good as the read: with most of
		// the accounts read, they are kept; with many missing, they wait.
		const complete = read + gone >= todo.length * 0.9;
		if (complete) {
			const rows = [...orbit]
				.filter(([, n]) => n >= config.orbitMin)
				.map(([did, followers]) => ({ did, followers }));
			const today = day(Date.now());
			// The first call replaces the day, even when there is nothing to write.
			for (let i = 0; i < Math.max(rows.length, 1); i += 1000) {
				const chunk = rows.slice(i, i + 1000);
				orbitRows += await retry(() =>
					store.rpc<number>('write_orbit', { p_day: today, p_rows: chunk, p_replace: i === 0 })
				);
			}
			await retry(() => store.rpc('graph_read', {}));
		} else {
			log.warn(
				`graph: only ${read} of ${todo.length} read; orbit and closeness wait for a fuller read`
			);
		}
	}
	log.info(
		`graph: ${read} read, ${gone} gone, ${failed.length} failed, ${orbitRows} in orbit` +
			(withRecords ? `, ${records} recent records` : '') +
			`, in ${Math.round((Date.now() - t0) / 1000)}s`
	);
	return { read, gone, failed, orbit: orbitRows, records };
}

/** A repo that is deactivated, taken down, suspended or not there at all. */
function isGone(e: RepoError): boolean {
	return (
		e.status === 400 &&
		/Repo(Deactivated|Takendown|Suspended|NotFound)|Could not find repo/i.test(e.message)
	);
}

/**
 * One account's follows and blocks. Those of tracked accounts are
 * reconciled; the rest are returned (follows only), for the orbit, with
 * the error that kept its blocks from being read, if one did.
 *
 * Blocks are read on their own terms: in December 2026 one member's PDS
 * answered every listing of their blocks with a 500 while listing their
 * follows fine. Their follows are still reconciled; their blocks are left
 * as they were.
 */
async function readGraph(
	store: Store,
	account: Account,
	pds: string,
	tracked: ReadonlySet<string>,
	source: 'backfill' | 'reconcile'
): Promise<{ outside: Set<string>; blocksFailed: string | null }> {
	const started = new Date().toISOString();
	const rows: { kind: string; rkey: string; subject: string; made: string | null }[] = [];
	const outside = new Set<string>();
	const complete: string[] = [];
	let blocksFailed: string | null = null;
	for (const [collection, kind] of [
		[FOLLOW, 'follow'],
		[BLOCK, 'block']
	] as const) {
		try {
			await readCollection(pds, account.did, collection, (page) => {
				for (const r of page) {
					const value = r.value as { subject?: unknown; createdAt?: unknown } | null;
					const subject = didOrNull(value?.subject);
					if (!subject || subject === account.did) continue;
					if (tracked.has(subject)) {
						const made = typeof value?.createdAt === 'string' ? Date.parse(value.createdAt) : NaN;
						rows.push({
							kind,
							rkey: r.rkey,
							subject,
							made: Number.isFinite(made) ? new Date(made).toISOString() : null
						});
					} else if (kind === 'follow') outside.add(subject);
				}
			});
			complete.push(kind);
		} catch (e) {
			if (kind === 'block' && e instanceof RepoError && e.status >= 500) {
				blocksFailed = e.message;
				continue;
			}
			throw e;
		}
	}
	await retry(() =>
		store.rpc('reconcile_graph', {
			p_actor: account.did,
			p_rows: rows,
			p_started: started,
			p_complete: true,
			p_source: source,
			p_kinds: complete
		})
	);
	return { outside, blocksFailed };
}

/**
 * Whether one account has an opt-out record, told to the database. Once
 * the database turns out not to have reconcile_optout (no 003), the rest
 * of the pass skips it.
 */
export async function readOptout(
	store: Pick<Store, 'rpc'>,
	log: Log,
	did: string,
	pds: string,
	state: { missing: boolean },
	get?: Parameters<typeof readCollection>[4]
): Promise<boolean | null> {
	if (state.missing) return null;
	const started = new Date().toISOString();
	let has = false;
	let made: string | null = null;
	try {
		await readCollection(
			pds,
			did,
			OPTOUT,
			(page) => {
				const first = page[0];
				if (!first) return false;
				has = true;
				const at = (first.value as { createdAt?: unknown } | null)?.createdAt;
				const ms = typeof at === 'string' ? Date.parse(at) : NaN;
				made = Number.isFinite(ms) ? new Date(ms).toISOString() : null;
				return false;
			},
			get
		);
	} catch (e) {
		log.debug(`graph: ${did}: opt-out not read: ${String((e as Error)?.message ?? e)}`);
		return null;
	}
	try {
		return await store.rpc<boolean>('reconcile_optout', {
			p_did: did,
			p_has: has,
			p_made: made,
			p_started: started
		});
	} catch (e) {
		if (e instanceof StoreError && e.status === 404) {
			state.missing = true;
			return null;
		}
		log.warn(`graph: ${did}: opt-out not written: ${String((e as Error)?.message ?? e)}`);
		return null;
	}
}

/** One account's posts, reposts and likes made since `cutoff`, stored as backfill. */
async function readRecent(
	store: Store,
	did: string,
	pds: string,
	cutoff: number,
	collections: readonly string[]
): Promise<number> {
	let stored = 0;
	const wants = matcher(collections);
	for (const collection of [POST, REPOST, LIKE].filter(wants)) {
		const rows: Row[] = [];
		await readCollection(pds, did, collection, (page) => {
			let oldest = Infinity;
			for (const r of page) {
				const row = storedRowOf(did, collection, r.rkey, r.value);
				if (!row) continue;
				const at = Date.parse(row.at);
				oldest = Math.min(oldest, at);
				if (at >= cutoff) rows.push(row);
			}
			// Newest first: once a page reaches past the cutoff, the rest is older.
			return oldest >= cutoff;
		});
		for (let i = 0; i < rows.length; i += 500) {
			const chunk = rows.slice(i, i + 500);
			stored += await retry(() =>
				store.rpc<number>('ingest', { p_events: chunk, p_source: 'backfill' })
			);
		}
	}
	return stored;
}

/** Roll up the whole days a backfill covered (the tick rolls up days as they end, from then on). */
export async function rollUpBackfill(store: Store, log: Log, days: number) {
	const today = Date.UTC(
		new Date().getUTCFullYear(),
		new Date().getUTCMonth(),
		new Date().getUTCDate()
	);
	for (let back = days - 1; back >= 1; back--) {
		const d = day(today - back * 24 * 60 * 60 * 1000);
		const n = await retry(() => store.rpc<number>('rollup_day', { p_day: d }));
		log.debug(`rollup: ${d}: ${n} flows`);
	}
	log.info(`rollup: ${days - 1} days rolled up from the backfill`);
}
