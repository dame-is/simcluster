/**
 * One channel of Colibri's, read and written as the signed-in member. The
 * reading is the same for every space that opens in a room of its own
 * (src/lib/atproto/pool.svelte.ts); this is what the channel's records come
 * to (./lines.ts), and writing them. It is loaded only when a member opens
 * the channel in the Chat room.
 *
 * Nothing here talks to Colibri. The channel is an atproto space, and each
 * person's messages are in their own repo in it, so this reads and writes
 * those as it does the group's own rooms. The space's host tells Colibri's
 * server when someone has written, which is how what is written here should
 * reach the people there. Whether the member may read or write is for the
 * space's host to say, and it asks Colibri, which goes by its own members
 * and roles.
 */

import type { OAuthSession } from '@atproto/oauth-client-browser';
import { keyOf } from '#lib/atproto/addresses.ts';
import { COLIBRI } from '#lib/atproto/config.ts';
import { handleName, haveNames } from '#lib/atproto/names.svelte.ts';
import { Pictures } from '#lib/atproto/pictures.svelte.ts';
import { codeOf, Pool, type AnyRecord } from '#lib/atproto/pool.svelte.ts';
import { tid } from '#lib/atproto/tid.ts';
import { missingScope, notAllowed } from '#lib/atproto/xrpc.ts';
import { hidden } from '#lib/blocks/hidden.svelte.ts';
import { clock } from '#lib/data/clock.svelte.ts';
import { CHANNEL_TYPE, COLLECTIONS, type ColibriChannel } from './address.ts';
import {
	channelFrom,
	messageRecord,
	reactionRecord,
	type Channel,
	type ColibriLine
} from './lines.ts';

/** How often to look for news while the channel is on the screen, as the site's own channels do. */
const WATCHED_MS = 2_000;

export class ColibriSpace extends Pool {
	readonly channel: ColibriChannel;
	#watched = false;

	/** The pictures that came with messages: fetched from their authors' servers through the space. */
	readonly pictures = new Pictures(
		(repo, cid) =>
			this.space
				.getBlob({ repo: repo as `did:${string}:${string}`, cid })
				.then((res) => res.body as Uint8Array),
		'colibri'
	);

	constructor(session: OAuthSession) {
		if (!COLIBRI) throw new Error('This build shows no channel of Colibri’s');
		super(session, {
			type: CHANNEL_TYPE,
			uri: COLIBRI.space,
			collections: Object.values(COLLECTIONS),
			name: 'colibri',
			unread: 'The channel could not be read just now. Trying again.',
			// The account the Colibri Space is: nobody to block or to wait for.
			not: COLIBRI.community,
			sight: (did) => hidden.sight(did),
			named: haveNames
		});
		this.channel = COLIBRI;
		void this.start();
	}

	/** The channel, rebuilt when a record changes, a name arrives or a block is learned of. */
	talk = $derived.by<Channel>(() => {
		this.opening.watch();
		return channelFrom(this.recs.values(), this.channel, {
			viewer: this.did,
			name: handleName,
			now: clock.now,
			sight: (did) => (did === this.channel.community ? null : hidden.sight(did))
		});
	});

	/** Look more often while the channel is on the screen, starting now. */
	watch(on: boolean) {
		if (on === this.#watched) return;
		this.#watched = on;
		if (on) this.refresh();
	}

	protected override every(): number {
		return this.#watched ? WATCHED_MS : super.every();
	}

	override close() {
		super.close();
		this.pictures.close();
	}

	/* ── Writing, as the signed-in member ── */

	/** Say something, to the channel or in answer to a message. What it says goes in at once. */
	say(text: string, parent: string | null, members: ReadonlyMap<string, string>): Promise<boolean> {
		return this.#write(messageRecord({ space: this.channel.space, text, parent, members }));
	}

	/** Put an emoji on a message, or take it off if it is on. */
	async react(line: ColibriLine, emoji: string): Promise<boolean> {
		const mine = line.tallies.find((tally) => tally.emoji === emoji)?.mine ?? [];
		if (!mine.length) return this.#write(reactionRecord(this.channel.space, line.id, emoji));
		const gone = await Promise.all(mine.map((rkey) => this.#delete(COLLECTIONS.reaction, rkey)));
		return gone.every(Boolean);
	}

	/** Delete one of the member's own messages. */
	remove(line: ColibriLine): Promise<boolean> {
		return line.mine ? this.#delete(COLLECTIONS.message, line.rkey) : Promise.resolve(false);
	}

	#sayWhy(e: unknown): string {
		const { error, status } = codeOf(e);
		if (status === 429)
			return 'Your server says you have written a lot just now. Wait a little and try again.';
		if (missingScope(error) || status === 401)
			return 'Your sign-in does not allow writing in this channel. Sign out and in again, then allow it.';
		if (notAllowed(error) || status === 403)
			return 'Colibri does not let you write in this channel.';
		return 'That did not save. Try again in a moment.';
	}

	/** Write one of Colibri's records into the member's repo in the channel. It shows at once, and goes again if their server refuses. */
	async #write(record: Record<string, unknown>): Promise<boolean> {
		const collection = String(record.$type);
		const rkey = tid();
		const key = keyOf(this.did, collection, rkey);
		const rec = { repo: this.did, collection, rkey, value: record, cid: '' };
		this.recs.set(key, rec);
		this.opening.show();
		try {
			const res = await this.space.createRecord(record as AnyRecord, rkey, { validate: false });
			const { cid } = (res as { body?: { cid?: unknown } } | undefined)?.body ?? {};
			// Until the next pull has it. A write with no CID to show for it is still a write.
			this.recs.set(key, { ...rec, cid: cid ? String(cid) : 'written' });
			this.opening.show();
			this.noteWriters();
			this.error = null;
			this.refresh();
			return true;
		} catch (e) {
			console.warn('colibri write', e);
			this.recs.delete(key);
			this.opening.show();
			this.error = this.#sayWhy(e);
			return false;
		}
	}

	/** Delete one of the member's records. It goes at once, and comes back if their server refuses. */
	async #delete(collection: string, rkey: string): Promise<boolean> {
		const key = keyOf(this.did, collection, rkey);
		const before = this.recs.get(key);
		this.recs.delete(key);
		this.opening.show();
		try {
			await this.space.deleteRecord(collection as AnyRecord['$type'], rkey);
			this.error = null;
			this.refresh();
			return true;
		} catch (e) {
			console.warn('colibri delete', e);
			if (before) this.recs.set(key, before);
			this.opening.show();
			this.error = this.#sayWhy(e);
			return false;
		}
	}
}
