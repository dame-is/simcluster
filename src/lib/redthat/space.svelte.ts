/**
 * The group's redth.at community, read and written as the signed-in member.
 * The reading is the same for every space that opens in a room of its own
 * (src/lib/atproto/pool.svelte.ts); this is what the community's records
 * come to, and writing them. It is loaded only when a member opens the
 * redth.at room.
 *
 * The records are redth.at's (./community.ts), so what is posted here shows
 * on redth.at too, and the other way round.
 */

import type { OAuthSession } from '@atproto/oauth-client-browser';
import { jsonToLex, type JsonValue } from '@atproto/lex-json';
import { keyOf } from '#lib/atproto/addresses.ts';
import { GROUP, LABEL, REDTHAT } from '#lib/atproto/config.ts';
import { haveNames, nameOf } from '#lib/atproto/names.svelte.ts';
import { codeOf, Pool, type AnyRecord } from '#lib/atproto/pool.svelte.ts';
import { CANNOT_WRITE, spaceless } from '#lib/atproto/spaceless.svelte.ts';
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

/** How long a label written from here is kept over what a pull says. */
const PENDING_MS = 40_000;

/** What a write hands back: the record's id in the room, its address, and its CID. */
export type Written = { id: string; uri: string; cid: string };

export class RedthatSpace extends Pool {
	/** The group's labels written from here and not yet pulled back: kept over what a pull says until then. */
	#pending = new Map<string, Raw | null>();
	/** Pictures fetched this visit, as addresses the page can show, by `repo cid`. */
	#pictures = new Map<string, Promise<string | null>>();
	#urls: string[] = [];

	constructor(session: OAuthSession) {
		super(session, {
			type: REDTHAT.type,
			uri: REDTHAT.space,
			collections: [...Object.values(REDTHAT.collections), REDTHAT.topics],
			name: 'redthat',
			unread: 'The community could not be read just now. Trying again.',
			refused: {
				app: 'The group’s redth.at community does not let this site in.',
				signIn:
					'Your sign-in does not allow the group’s redth.at community yet. Sign out and in again to grant it.'
			},
			// The group's own repo there holds only its labels.
			not: GROUP.did,
			sight: (did) => hidden.sight(did),
			named: haveNames
		});
		void this.start();
	}

	/** The community, rebuilt when a record changes, a name arrives or a block is learned of. */
	community = $derived.by<Community>(() => {
		this.opening.watch();
		return communityFrom(this.recs.values(), {
			viewer: this.did,
			name: nameOf,
			now: clock.now,
			sight: (did) => hidden.sight(did)
		});
	});

	override close() {
		super.close();
		for (const url of this.#urls) URL.revokeObjectURL(url);
		this.#urls = [];
		this.#pictures.clear();
	}

	protected override pulled(repo: string) {
		if (repo === GROUP.did) this.#reapply();
	}

	/** Put back the group's labels written from here that a pull has not caught up with. */
	#reapply() {
		for (const [key, raw] of this.#pending) {
			if (raw) this.recs.set(key, raw);
			else this.recs.delete(key);
		}
	}

	/* ── Writing, as the signed-in member ── */

	#sayWhy(e: unknown): string {
		if (spaceless.learn(this.did, e)) return CANNOT_WRITE;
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
		if (this.nowhere()) return null;
		const collection = String(record.$type);
		const key = rkey ?? tid();
		try {
			const res = rkey
				? await this.space.putRecord(record as AnyRecord, key, { validate: false })
				: await this.space.createRecord(record as AnyRecord, key, { validate: false });
			const body = (res as { body?: { cid?: unknown; uri?: unknown } } | undefined)?.body;
			const cid = typeof body?.cid === 'string' ? body.cid : String(body?.cid ?? '');
			if (!cid) throw new Error('No CID came back');
			// Shown at once, until the next pull has it.
			this.recs.set(keyOf(this.did, collection, key), {
				repo: this.did,
				collection,
				rkey: key,
				value: record,
				cid
			});
			this.opening.show();
			this.noteWriters();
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
		if (this.nowhere()) return false;
		const key = keyOf(this.did, collection, rkey);
		const before = this.recs.get(key);
		this.recs.delete(key);
		this.opening.show();
		try {
			await this.space.deleteRecord(collection as AnyRecord['$type'], rkey);
			this.refresh();
			return true;
		} catch (e) {
			console.warn('redthat delete', e);
			if (before) this.recs.set(key, before);
			this.opening.show();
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
		if (this.nowhere()) return null;
		try {
			const answer = await uploadBlob<{ blob: JsonValue }>(this.session, blob);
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
			got = this.reads
				.getBlob({ repo: repo as `did:${string}:${string}`, cid })
				.then((res) => {
					const body = res.body as unknown;
					if (!(body instanceof Uint8Array) || this.closed) return null;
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
		const before = this.recs.get(key) ?? null;
		const raw: Raw | null = record
			? { repo: GROUP.did, collection: LABEL, rkey, value: record, cid: '' }
			: null;
		this.#pending.set(key, raw);
		this.#reapply();
		this.opening.show();
		try {
			await send();
			this.refresh();
			// By then a pull has had it back from the group's repo, and it needn't be held over one.
			setTimeout(() => {
				if (this.#pending.get(key) === raw) this.#pending.delete(key);
			}, PENDING_MS);
		} catch (e) {
			if (this.#pending.get(key) === raw) this.#pending.delete(key);
			if (before) this.recs.set(key, before);
			else this.recs.delete(key);
			this.opening.show();
			throw e;
		}
	}
}
