/**
 * The group's redth.at community, read and written as the signed-in member,
 * the way the Rainshare board is (src/lib/rainshare/space.svelte.ts): the
 * group's host keeps the list of who has written and decides who may read;
 * each member's records are in their own repo, kept by their own server.
 * This asks the host now and then which repos changed and pulls those. It
 * is loaded only when a member opens the redth.at room.
 *
 * The records are redth.at's (./community.ts), so what is posted here shows
 * on redth.at too, and the other way round.
 */

import type { OAuthSession } from '@atproto/oauth-client-browser';
import { SpaceClient } from '@atproto/lex-space';
import type { Cid } from '@atproto/lex-data';
import { jsonToLex, type JsonValue } from '@atproto/lex-json';
import { l } from '@atproto/lex-schema';
import { GROUP, LABEL, REDTHAT } from '#lib/atproto/config.ts';
import { nameOf } from '#lib/atproto/names.svelte.ts';
import { tid } from '#lib/atproto/tid.ts';
import { missingScope, notAllowed, uploadBlob } from '#lib/atproto/xrpc.ts';
import { hidden } from '#lib/blocks/hidden.svelte.ts';
import { clock } from '#lib/data/clock.svelte.ts';
import {
	communityFrom,
	idOf,
	refTo,
	splitId,
	voteKey,
	voteRecord,
	type Community,
	type Direction,
	type Raw,
	type Tally
} from './community.ts';

/**
 * `opening`: the first read. `live`: reading and writing. `missing`: the
 * group has no redth.at community, or does not let this member read it.
 * `denied`: this sign-in may not use it (signing in again grants it).
 * `error`: the last read failed; it is tried again.
 */
export type CommunityStatus = 'opening' | 'live' | 'missing' | 'denied' | 'error';

const EVERY_MS = 20_000;
const BACKOFF_MS = 90_000;
const LANES = 4;

/** redth.at's space type. Its collections are left out: the records are checked when read (./community.ts). */
const SCHEMA = l.space('literal:self', REDTHAT.type, []);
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

/** What a write hands back: the record's id in the room, its address, and its CID. */
export type Written = { id: string; uri: string; cid: string };

export class RedthatSpace {
	status = $state<CommunityStatus>('opening');
	error = $state<string | null>(null);
	/** Everyone who has written in the community, for the blocks the site reads (src/lib/blocks). */
	writers = $state.raw<string[]>([]);
	readonly did: string;

	#session: OAuthSession;
	#space: Space;
	#recs = new Map<string, Raw>();
	/** The CID of each record as last pulled, which the next pull checks its changes against. */
	#cids = new Map<string, Cid>();
	#heads = new Map<string, Head>();
	#retry = new Set<string>();
	/** The group's labels written from here and not yet pulled back: kept over what a pull says until then. */
	#pending = new Map<string, Raw | null>();
	#cursor: string | undefined;
	#version = $state(0);
	#closed = false;
	#running = false;
	#failures = 0;
	#timer: ReturnType<typeof setTimeout> | undefined;
	/** Pictures fetched this visit, as addresses the page can show, by `repo cid`. */
	#pictures = new Map<string, Promise<string | null>>();
	#urls: string[] = [];

	constructor(session: OAuthSession) {
		this.did = session.did;
		this.#session = session;
		const agent = {
			did: session.did,
			fetchHandler: (path: `/${string}`, init: RequestInit) => session.fetchHandler(path, init)
		};
		this.#space = SpaceClient.openSpace(SCHEMA, REDTHAT.space, { agent });
		document.addEventListener('visibilitychange', this.#onVisibility);
		void this.#sync();
	}

	/** The community, rebuilt when a record changes, a name arrives or a block is learned of. */
	community = $derived.by<Community>(() => {
		void this.#version;
		return communityFrom(this.#recs.values(), {
			viewer: this.did,
			name: nameOf,
			now: clock.now,
			sight: (did) => hidden.sight(did)
		});
	});

	close() {
		this.#closed = true;
		clearTimeout(this.#timer);
		document.removeEventListener('visibilitychange', this.#onVisibility);
		for (const url of this.#urls) URL.revokeObjectURL(url);
		this.#urls = [];
		this.#pictures.clear();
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
								console.warn('redthat pull', repo, e);
								this.#retry.add(repo);
							}
						);
					}
				})
			);
			this.#cursor = top;
			if (this.#closed) return;
			this.#learnWriters();
			this.status = 'live';
			this.error = null;
			this.#failures = 0;
		} catch (e) {
			if (this.#closed) return;
			console.warn('redthat', e);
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
						? 'The group’s redth.at community does not let this site in.'
						: 'Your sign-in does not allow the group’s redth.at community yet. Sign out and in again to grant it.';
				this.close();
				return;
			}
			this.#failures++;
			if (this.status !== 'live') this.status = 'error';
			this.error = 'The community could not be read just now. Trying again.';
		} finally {
			this.#running = false;
			this.#schedule();
		}
	}

	/** Who has written, from the records held: what the blocks are read for. */
	#learnWriters() {
		const seen = new Set<string>();
		for (const raw of this.#recs.values()) if (raw.repo !== GROUP.did) seen.add(raw.repo);
		const list = [...seen].sort();
		if (list.join(' ') !== this.writers.join(' ')) this.writers = list;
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
		if (repo === GROUP.did) this.#reapply();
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
		if (repo === GROUP.did) this.#reapply();
		this.#version++;
	}

	/** Put back the group's labels written from here that a pull has not caught up with. */
	#reapply() {
		for (const [key, raw] of this.#pending) {
			if (raw) this.#recs.set(key, raw);
			else this.#recs.delete(key);
		}
	}

	/* ── Writing, as the signed-in member ── */

	#sayWhy(e: unknown): string {
		const { error, status } = codeOf(e);
		if (status === 429)
			return 'Your server says you have written a lot just now. Wait a little and try again.';
		if (missingScope(error) || status === 401)
			return 'Your sign-in does not allow writing in the group’s redth.at community yet. Sign out and in again to grant it.';
		if (notAllowed(error) || status === 403)
			return 'The group does not let you write in its redth.at community.';
		return 'That did not save. Try again in a moment.';
	}

	/**
	 * Write a record of redth.at's into this member's repo in the space: a new
	 * one under a new key, or one under the key given (a vote, which has one
	 * of its own). What comes back once their server has it is its id,
	 * address and CID; null, with the reason in `error`, if it refused.
	 */
	async write(record: Record<string, unknown>, rkey?: string): Promise<Written | null> {
		const collection = String(record.$type);
		const key = rkey ?? tid();
		try {
			const res = rkey
				? await this.#space.putRecord(record as AnyRecord, key, { validate: false })
				: await this.#space.createRecord(record as AnyRecord, key, { validate: false });
			const body = (res as { body?: { cid?: unknown; uri?: unknown } } | undefined)?.body;
			const cid = typeof body?.cid === 'string' ? body.cid : String(body?.cid ?? '');
			if (!cid) throw new Error('No CID came back');
			// Shown at once, until the next pull has it.
			this.#recs.set(keyOf(this.did, collection, key), {
				repo: this.did,
				collection,
				rkey: key,
				value: record,
				cid
			});
			this.#version++;
			this.#learnWriters();
			this.error = null;
			this.refresh();
			const id = idOf({ repo: this.did, rkey: key });
			return { id, uri: `${REDTHAT.space}/${this.did}/${collection}/${key}`, cid };
		} catch (e) {
			console.warn('redthat write', e);
			this.error = this.#sayWhy(e);
			return null;
		}
	}

	/** Delete one of this member's records. It goes at once, and comes back if their server refuses. */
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
			console.warn('redthat delete', e);
			if (before) this.#recs.set(key, before);
			this.#version++;
			this.error = this.#sayWhy(e);
			return false;
		}
	}

	/**
	 * Vote on a post or comment, change the vote, or take it back (null).
	 * A vote is kept under a key of its own (voteKey), so there is one for
	 * each person and thing; one another app kept under another key is
	 * taken back when this one is written.
	 */
	async vote(
		subject: { repo: string; rkey: string; uri: string; cid: string; tally: Tally },
		direction: Direction | null
	): Promise<boolean> {
		const held = subject.tally.mineKey;
		const key = voteKey(subject) ?? held ?? tid();
		if (direction === null) return held ? this.remove(REDTHAT.collections.vote, held) : true;
		const ok = await this.write(voteRecord(refTo(subject), direction), key);
		if (ok && held && held !== key) await this.remove(REDTHAT.collections.vote, held);
		return !!ok;
	}

	/**
	 * Vote up what the member has just written, as redth.at does for a new
	 * post or comment (seen in the group's first records there), so the
	 * scores agree between the two. If it doesn't save, nothing is said:
	 * the post or comment itself did.
	 */
	async voteUp(written: Written): Promise<void> {
		const at = splitId(written.id);
		const key = at && voteKey(at);
		if (!key) return;
		const before = this.error;
		const ok = await this.write(voteRecord({ uri: written.uri, cid: written.cid }, 'up'), key);
		if (!ok) this.error = before;
	}

	/**
	 * Upload a picture to the member's own server, for a post or comment: it
	 * is kept there like any other, and the record in the space points at it.
	 * What comes back is the blob as a record takes it; null, with the reason
	 * in `error`, if it couldn't be uploaded.
	 */
	async upload(blob: Blob): Promise<unknown | null> {
		try {
			const answer = await uploadBlob<{ blob: JsonValue }>(this.#session, blob);
			return jsonToLex(answer.blob);
		} catch (e) {
			console.warn('redthat upload', e);
			const { error, status } = codeOf(e);
			this.error =
				missingScope(error) || status === 401 || status === 403
					? 'Your sign-in does not allow uploading pictures yet. Sign out and in again to grant it.'
					: status === 413
						? 'That picture is too big for your server.'
						: 'That picture didn’t upload. Try again in a moment.';
			return null;
		}
	}

	/**
	 * A picture in the community, as an address the page can show: fetched
	 * from its author's server through the space, since only members may
	 * read it, and checked against its CID. Null if it can't be had.
	 */
	picture(repo: string, cid: string): Promise<string | null> {
		const key = `${repo} ${cid}`;
		let got = this.#pictures.get(key);
		if (!got) {
			got = this.#space
				.getBlob({ repo: repo as `did:${string}:${string}`, cid })
				.then((res) => {
					const body = res.body as unknown;
					if (!(body instanceof Uint8Array) || this.#closed) return null;
					const type = typeof res.encoding === 'string' ? res.encoding : '';
					if (!type.startsWith('image/')) return null;
					const url = URL.createObjectURL(new Blob([body as BlobPart], { type }));
					this.#urls.push(url);
					return url;
				})
				.catch((e) => {
					console.warn('redthat picture', repo, cid, e);
					this.#pictures.delete(key);
					return null;
				});
			this.#pictures.set(key, got);
		}
		return got;
	}

	/**
	 * Write one of the group's labels in the space (`record`), or delete it
	 * (null), as the group: shown at once, and kept until a pull has it.
	 * `send` makes the request, as the group (src/lib/atproto/moderation.svelte.ts).
	 */
	async asGroup(
		rkey: string,
		record: Record<string, unknown> | null,
		send: () => Promise<unknown>
	) {
		const key = keyOf(GROUP.did, LABEL, rkey);
		const before = this.#recs.get(key) ?? null;
		const raw: Raw | null = record
			? { repo: GROUP.did, collection: LABEL, rkey, value: record, cid: '' }
			: null;
		this.#pending.set(key, raw);
		this.#reapply();
		this.#version++;
		try {
			await send();
			this.refresh();
			// By then a pull has had it back from the group's repo, and it needn't be held over one.
			setTimeout(() => {
				if (this.#pending.get(key) === raw) this.#pending.delete(key);
			}, EVERY_MS * 2);
		} catch (e) {
			if (this.#pending.get(key) === raw) this.#pending.delete(key);
			if (before) this.#recs.set(key, before);
			else this.#recs.delete(key);
			this.#version++;
			throw e;
		}
	}

	dismiss() {
		this.error = null;
	}
}
