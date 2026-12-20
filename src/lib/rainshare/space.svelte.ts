/**
 * The group's Rainshare board space, read and written as the signed-in
 * member, the way the rooms' space is (src/lib/atproto/rooms.svelte.ts):
 * the group's host keeps the list of who has written and decides who may
 * read; each member's records are in their own repo, kept by their own
 * server. This asks the host now and then which repos changed and pulls
 * those. It is loaded only when a member opens the Rainshare room.
 *
 * The records are Rainshare's, made with Rainshare's own code (./kit.js),
 * so what is asked or turned in here shows on rainshare.dev too.
 */

import type { OAuthSession } from '@atproto/oauth-client-browser';
import { SpaceClient } from '@atproto/lex-space';
import type { Cid } from '@atproto/lex-data';
import { l } from '@atproto/lex-schema';
import { RAINSHARE } from '#lib/atproto/config.ts';
import { nameOf } from '#lib/atproto/names.svelte.ts';
import { missingScope, notAllowed } from '#lib/atproto/xrpc.ts';
import { tid } from '#lib/atproto/tid.ts';
import { clock } from '#lib/data/clock.svelte.ts';
import { boardFrom, idOf, type Ask, type Raw } from './board.ts';

/**
 * `opening`: the first read. `live`: reading and writing. `missing`: the
 * group has no Rainshare board, or does not let this member read it.
 * `denied`: this sign-in may not use it (signing in again grants it).
 * `error`: the last read failed; it is tried again.
 */
export type BoardStatus = 'opening' | 'live' | 'missing' | 'denied' | 'error';

const EVERY_MS = 20_000;
const BACKOFF_MS = 90_000;
const LANES = 4;

/** Rainshare's space type. Its collections are left out: the records are checked when read (./board.ts). */
const SCHEMA = l.space('literal:self', RAINSHARE.type, []);
type Space = SpaceClient<typeof SCHEMA>;
type Head = NonNullable<Parameters<SpaceClient['pullRepo']>[0]['head']>;
type AnyRecord = Parameters<SpaceClient['createRecord']>[0];

function codeOf(e: unknown): { error?: string; status?: number } {
	if (!e || typeof e !== 'object') return {};
	const { error, status } = e as { error?: unknown; status?: unknown };
	return {
		error: typeof error === 'string' ? error : undefined,
		status: typeof status === 'number' ? status : undefined
	};
}

const keyOf = (repo: string, collection: string, rkey: string) => `${repo} ${collection} ${rkey}`;

export class RainshareSpace {
	status = $state<BoardStatus>('opening');
	error = $state<string | null>(null);
	readonly did: string;

	#space: Space;
	#recs = new Map<string, Raw>();
	/** The CID of each record as last pulled, which the next pull checks its changes against. */
	#cids = new Map<string, Cid>();
	#heads = new Map<string, Head>();
	#retry = new Set<string>();
	#cursor: string | undefined;
	#version = $state(0);
	#closed = false;
	#running = false;
	#failures = 0;
	#timer: ReturnType<typeof setTimeout> | undefined;

	constructor(session: OAuthSession) {
		this.did = session.did;
		const agent = {
			did: session.did,
			fetchHandler: (path: `/${string}`, init: RequestInit) => session.fetchHandler(path, init)
		};
		this.#space = SpaceClient.openSpace(SCHEMA, RAINSHARE.space, { agent });
		document.addEventListener('visibilitychange', this.#onVisibility);
		void this.#sync();
	}

	/** The board, rebuilt when a record changes or a name arrives. */
	asks = $derived.by<Ask[]>(() => {
		void this.#version;
		return boardFrom(this.#recs.values(), { viewer: this.did, name: nameOf, now: clock.now });
	});

	close() {
		this.#closed = true;
		clearTimeout(this.#timer);
		document.removeEventListener('visibilitychange', this.#onVisibility);
	}

	/** Look again soon: after writing, or when asked to. */
	refresh() {
		this.#schedule(300);
	}

	#onVisibility = () => {
		if (document.visibilityState === 'visible') this.#schedule(0);
		else clearTimeout(this.#timer);
	};

	#schedule(ms?: number) {
		clearTimeout(this.#timer);
		if (this.#closed || document.visibilityState === 'hidden') return;
		const wait =
			ms ?? (this.#failures ? Math.min(BACKOFF_MS, EVERY_MS * 2 ** this.#failures) : EVERY_MS);
		this.#timer = setTimeout(() => void this.#sync(), wait);
	}

	async #sync() {
		if (this.#running || this.#closed) return;
		this.#running = true;
		try {
			const dirty = new Set<string>(this.#retry);
			let top = this.#cursor;
			for await (const writer of this.#space.writers(
				this.#cursor ? { cursor: this.#cursor } : {}
			)) {
				if (!top || writer.spaceRev > top) top = writer.spaceRev;
				if (writer.$type === 'com.atproto.space.defs#repoRemoved') {
					this.#replace(writer.repo, []);
					this.#heads.delete(writer.repo);
					this.#retry.delete(writer.repo);
					dirty.delete(writer.repo);
				} else if (this.#heads.get(writer.repo)?.rev !== writer.repoRev) {
					dirty.add(writer.repo);
				}
			}
			const repos = [...dirty];
			let next = 0;
			await Promise.all(
				Array.from({ length: Math.min(LANES, repos.length) }, async () => {
					while (next < repos.length) {
						const repo = repos[next++];
						await this.#pull(repo).then(
							() => void this.#retry.delete(repo),
							(e) => {
								console.warn('Rainshare pull', repo, e);
								this.#retry.add(repo);
							}
						);
					}
				})
			);
			this.#cursor = top;
			if (this.#closed) return;
			this.status = 'live';
			this.error = null;
			this.#failures = 0;
		} catch (e) {
			if (this.#closed) return;
			console.warn('Rainshare', e);
			const { error, status } = codeOf(e);
			if (error === 'SpaceNotFound' || error === 'SpaceDeleted' || notAllowed(error)) {
				this.status = 'missing';
				this.close();
				return;
			}
			if (error === 'AppNotAuthorized' || missingScope(error) || status === 403) {
				this.status = 'denied';
				this.error =
					error === 'AppNotAuthorized'
						? 'The group’s Rainshare board does not let this site in.'
						: 'Your sign-in does not allow the Rainshare board yet. Sign out and in again to grant it.';
				this.close();
				return;
			}
			this.#failures++;
			if (this.status !== 'live') this.status = 'error';
			this.error = 'The board could not be read just now. Trying again.';
		} finally {
			this.#running = false;
			this.#schedule();
		}
	}

	async #pull(repo: string) {
		const did = repo as `did:${string}:${string}`;
		const lookup = (collection: string, rkey: string) =>
			this.#cids.get(keyOf(repo, collection, rkey)) ?? null;
		const head = this.#heads.get(repo);
		const pulled = await this.#space.pullRepo(
			head ? { repo: did, head, lookup } : { repo: did, lookup }
		);
		if (pulled.type === 'changes') {
			for (const { collection, rkey, cid, record } of pulled.changes) {
				const key = keyOf(repo, collection, rkey);
				if (cid && record) {
					this.#recs.set(key, { repo, collection, rkey, value: record, cid: cid.toString() });
					this.#cids.set(key, cid);
				} else {
					this.#recs.delete(key);
					this.#cids.delete(key);
				}
			}
			this.#heads.set(repo, pulled.head);
		} else if (pulled.type === 'snapshot') {
			this.#replace(repo, pulled.records);
			this.#heads.set(repo, pulled.head);
		} else {
			this.#replace(repo, []);
			this.#heads.delete(repo);
		}
		this.#version++;
	}

	/** Swap all of one repo's records for these. */
	#replace(
		repo: string,
		records: { collection: string; rkey: string; record: unknown; cid: Cid }[]
	) {
		const prefix = `${repo} `;
		for (const key of [...this.#recs.keys()]) {
			if (key.startsWith(prefix)) {
				this.#recs.delete(key);
				this.#cids.delete(key);
			}
		}
		for (const { collection, rkey, record, cid } of records) {
			const key = keyOf(repo, collection, rkey);
			this.#recs.set(key, { repo, collection, rkey, value: record, cid: cid.toString() });
			this.#cids.set(key, cid);
		}
		this.#version++;
	}

	/* ── Writing, as the signed-in member ── */

	#sayWhy(e: unknown): string {
		const { error, status } = codeOf(e);
		if (status === 429)
			return 'Your server says you have written a lot just now. Wait a little and try again.';
		if (missingScope(error) || status === 401)
			return 'Your sign-in does not allow writing on the Rainshare board yet. Sign out and in again to grant it.';
		if (notAllowed(error) || status === 403)
			return 'The group does not let you write on its Rainshare board.';
		return 'That did not save. Try again in a moment.';
	}

	/**
	 * Write a record of Rainshare's into this member's repo in the space:
	 * a new one under a new key, or one of theirs again under its key. The
	 * id (`repo/rkey`) comes back once their server has it; null, with the
	 * reason in `error`, if it refused.
	 */
	async write(record: Record<string, unknown>, rkey?: string): Promise<string | null> {
		const collection = String(record.$type);
		const key = rkey ?? tid();
		// What's undefined isn't sent: records hold only what was said.
		const clean = JSON.parse(JSON.stringify(record)) as AnyRecord;
		try {
			const at = rkey
				? await this.#space.putRecord(clean, key, { validate: false })
				: await this.#space.createRecord(clean, key, { validate: false });
			// What their server answered: the new record's address and CID. Shown at once, until the next pull has it.
			const said = (at as { body?: { cid?: unknown } } | undefined)?.body?.cid;
			const cid = typeof said === 'string' ? said : null;
			if (cid) {
				this.#recs.set(keyOf(this.did, collection, key), {
					repo: this.did,
					collection,
					rkey: key,
					value: clean,
					cid
				});
				this.#version++;
			}
			this.error = null;
			this.refresh();
			return idOf({ repo: this.did, rkey: key });
		} catch (e) {
			console.warn('Rainshare write', e);
			this.error = this.#sayWhy(e);
			return null;
		}
	}

	/** Delete one of this member's records. */
	async remove(collection: string, rkey: string): Promise<boolean> {
		const key = keyOf(this.did, collection, rkey);
		const before = this.#recs.get(key);
		this.#recs.delete(key);
		this.#version++;
		try {
			await this.#space.deleteRecord(collection as AnyRecord['$type'], rkey);
			this.refresh();
			return true;
		} catch (e) {
			console.warn('Rainshare delete', e);
			if (before) this.#recs.set(key, before);
			this.#version++;
			this.error = this.#sayWhy(e);
			return false;
		}
	}

	dismiss() {
		this.error = null;
	}
}
