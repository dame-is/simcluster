/**
 * The group's Rainshare board space, read and written as the signed-in
 * member. The reading is the same for every space that opens in a room of
 * its own (src/lib/atproto/pool.svelte.ts); this is what the board's
 * records come to, and writing them. It is loaded only when a member opens
 * the Rainshare room.
 *
 * The records are Rainshare's, made with Rainshare's own code (./kit.js),
 * so what is asked or turned in here shows on rainshare.dev too.
 */

import type { OAuthSession } from '@atproto/oauth-client-browser';
import { keyOf } from '#lib/atproto/addresses.ts';
import { RAINSHARE } from '#lib/atproto/config.ts';
import { haveNames, nameOf } from '#lib/atproto/names.svelte.ts';
import { codeOf, Pool, type AnyRecord } from '#lib/atproto/pool.svelte.ts';
import { CANNOT_WRITE, spaceless } from '#lib/atproto/spaceless.svelte.ts';
import { missingScope, notAllowed } from '#lib/atproto/xrpc.ts';
import { tid } from '#lib/atproto/tid.ts';
import { clock } from '#lib/data/clock.svelte.ts';
import { boardFrom, idOf, type Ask } from './board.ts';

export class RainshareSpace extends Pool {
	constructor(session: OAuthSession) {
		super(session, {
			type: RAINSHARE.type,
			uri: RAINSHARE.space,
			collections: Object.values(RAINSHARE.collections),
			name: 'Rainshare',
			unread: 'The board could not be read just now. Trying again.',
			refused: {
				app: 'The group’s Rainshare board does not let this site in.',
				signIn:
					'Your sign-in does not allow the Rainshare board yet. Sign out and in again to grant it.'
			},
			named: haveNames
		});
		void this.start();
	}

	/** The board, rebuilt when a record changes or a name arrives. */
	asks = $derived.by<Ask[]>(() => {
		this.opening.watch();
		return boardFrom(this.recs.values(), { viewer: this.did, name: nameOf, now: clock.now });
	});

	/* ── Writing, as the signed-in member ── */

	#sayWhy(e: unknown): string {
		if (spaceless.learn(this.did, e)) return CANNOT_WRITE;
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
		if (this.nowhere()) return null;
		const collection = String(record.$type);
		const key = rkey ?? tid();
		// What's undefined isn't sent: records hold only what was said.
		const clean = JSON.parse(JSON.stringify(record)) as AnyRecord;
		try {
			const at = rkey
				? await this.space.putRecord(clean, key, { validate: false })
				: await this.space.createRecord(clean, key, { validate: false });
			// What their server answered: the new record's address and CID. Shown at once, until the next pull has it.
			const said = (at as { body?: { cid?: unknown } } | undefined)?.body?.cid;
			const cid = typeof said === 'string' ? said : null;
			if (cid) {
				this.recs.set(keyOf(this.did, collection, key), {
					repo: this.did,
					collection,
					rkey: key,
					value: clean,
					cid
				});
				this.opening.show();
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
			console.warn('Rainshare delete', e);
			if (before) this.recs.set(key, before);
			this.opening.show();
			this.error = this.#sayWhy(e);
			return false;
		}
	}
}
