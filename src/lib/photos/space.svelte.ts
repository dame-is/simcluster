/**
 * The group's Grain pool, read and written as the signed-in member. The
 * reading is the same for every space that opens in a room of its own
 * (src/lib/atproto/pool.svelte.ts). It is loaded only when a member opens
 * the Photos room.
 *
 * The records are Grain's (./album.ts), so an album made here is a gallery
 * on grain.social too, once the group has connected Grain, and one made on
 * Grain shows here.
 *
 * The pictures themselves are blobs in the space: only a member may read
 * them, so they can't be shown by address as a public picture is. Each is
 * fetched from its author's server with the space's credential and shown
 * from memory (src/lib/atproto/pictures.svelte.ts, which the chat's
 * pictures use too; ./Picture.svelte holds one while it is on screen).
 */

import type { OAuthSession } from '@atproto/oauth-client-browser';
import type { SpaceWriteOperationHelper } from '@atproto/lex-space';
import { keyOf } from '#lib/atproto/addresses.ts';
import { GRAIN } from '#lib/atproto/config.ts';
import { Pictures, type Picture } from '#lib/atproto/pictures.svelte.ts';
import { codeOf, Pool, type AnyRecord } from '#lib/atproto/pool.svelte.ts';
import { missingScope, notAllowed, uploadBlob } from '#lib/atproto/xrpc.ts';
import { hidden } from '#lib/blocks/hidden.svelte.ts';
import { tid } from '#lib/atproto/tid.ts';
import { clock } from '#lib/data/clock.svelte.ts';
import { prepareImage } from '#lib/bluesky/images.ts';
import { albumsFrom, blobOf, idOf, ownedBy, type Album } from './album.ts';
import {
	addProblem,
	addWrites,
	albumWrites,
	commentRecord,
	faveRecord,
	type BlobRef,
	type Write
} from './draft.ts';

export type Pick = { file: File; alt: string };

/** A picked photo once uploaded: its blob, its size and description, and the member's own copy. */
type Uploaded = { blob: BlobRef; width: number; height: number; alt: string; local: Blob };

export class PhotoSpace extends Pool {
	/** A write was refused for want of the room's permission, though reading works: the room asks for it again. */
	mustAllow = $state(false);

	#pictures = new Pictures(
		(repo, cid) =>
			this.space
				.getBlob({ repo: repo as `did:${string}:${string}`, cid })
				.then((res) => res.body as Uint8Array),
		'Photos'
	);

	constructor(session: OAuthSession) {
		super(session, {
			type: GRAIN.type,
			uri: GRAIN.space,
			collections: Object.values(GRAIN.collections),
			name: 'Photos',
			unread: 'The photos could not be read just now. Trying again.',
			sight: (did) => hidden.sight(did)
		});
		void this.start();
	}

	albums = $derived.by<Album[]>(() => {
		this.opening.watch();
		return albumsFrom(this.recs.values(), { viewer: this.did, now: clock.now });
	});

	override close() {
		super.close();
		this.#pictures.close();
	}

	/* ── Pictures ── */

	/** A picture from the pool, kept while held: give it back with `release` once it's off screen. */
	hold(repo: string, cid: string, mime: string): Picture {
		return this.#pictures.hold(repo, cid, mime);
	}

	release(repo: string, cid: string) {
		this.#pictures.release(repo, cid);
	}

	/* ── Writing, as the signed-in member ── */

	#sayWhy(e: unknown): string {
		const { error, status } = codeOf(e);
		if (status === 429)
			return 'Your server says you have written a lot just now. Wait a little and try again.';
		if (missingScope(error) || status === 401) {
			this.mustAllow = true;
			return 'Your sign-in does not allow sharing photos yet. Allow it at the top of the room.';
		}
		if (notAllowed(error) || status === 403) return 'The group does not let you add to its photos.';
		if (error === 'PayloadTooLarge' || status === 413)
			return 'Your server would not take one of those pictures: it is too large.';
		return 'That did not save. Try again in a moment.';
	}

	/** Write these records in one go, and show them at once. */
	async #apply(writes: Write[]) {
		// Raw operations: the space is opened without Grain's lexicons, and the records were checked here.
		const ops = writes as unknown as SpaceWriteOperationHelper.Operation[];
		const out = await this.space.applyWrites(() => ops, { validate: false });
		const results = (out as { body?: { results?: { cid?: unknown }[] } } | undefined)?.body
			?.results;
		writes.forEach((write, i) => {
			const key = keyOf(this.did, write.collection, write.rkey);
			if ('value' in write) {
				const cid = results?.[i]?.cid;
				this.recs.set(key, {
					repo: this.did,
					collection: write.collection,
					rkey: write.rkey,
					value: write.value,
					cid: typeof cid === 'string' ? cid : ''
				});
			} else {
				this.recs.delete(key);
			}
		});
		this.opening.show();
		this.noteWriters();
		this.refresh();
	}

	/**
	 * Each photo redrawn (which leaves what the file carried besides the
	 * picture behind) and uploaded to the member's own server, in turn.
	 * `progress` hears how many are uploaded. Null, with the reason in
	 * `error`, if one couldn't be read; a refusal from the server is thrown.
	 */
	async #upload(picks: Pick[], progress: (done: number) => void): Promise<Uploaded[] | null> {
		const ready: Uploaded[] = [];
		for (const pick of picks) {
			let prepared;
			try {
				prepared = await prepareImage(pick.file);
			} catch {
				this.error = `“${pick.file.name}” couldn’t be read as a picture, or made small enough to share.`;
				return null;
			}
			const out = await uploadBlob<{ blob?: BlobRef }>(this.session, prepared.blob);
			if (!out?.blob) throw new Error('No blob in the answer');
			ready.push({ ...prepared, blob: out.blob, alt: pick.alt, local: prepared.blob });
			progress(ready.length);
		}
		return ready;
	}

	/** Write these, and keep the member's own copies of the pictures to show at once. */
	async #applyWithPictures(writes: Write[], ready: Uploaded[]) {
		await this.#apply(writes);
		for (const one of ready) {
			const cid = blobOf(one.blob)?.cid;
			if (cid) this.#pictures.keep(this.did, cid, one.local);
		}
		this.error = null;
	}

	/**
	 * Make an album of these photos: each one uploaded, then everything
	 * written in the pool in one go. The new album's id comes back; null, with
	 * the reason in `error`, if something refused.
	 */
	async createAlbum(
		album: { title: string; description: string; warnings: string[]; photos: Pick[] },
		progress: (done: number) => void = () => {}
	): Promise<string | null> {
		try {
			const ready = await this.#upload(album.photos, progress);
			if (!ready) return null;
			const { writes, rkey } = albumWrites(this.did, { ...album, photos: ready });
			await this.#applyWithPictures(writes, ready);
			return idOf(this.did, rkey);
		} catch (e) {
			console.warn('Photos album', e);
			this.error = this.#sayWhy(e);
			return null;
		}
	}

	/**
	 * Add these photos to one of the member's albums, after its last, as
	 * `createAlbum` writes them. False, with the reason in `error`, if
	 * something refused.
	 */
	async addPhotos(
		album: Album,
		photos: Pick[],
		progress: (done: number) => void = () => {}
	): Promise<boolean> {
		if (album.repo !== this.did) return false;
		const problem = addProblem(album.photos.length, photos.length);
		if (problem) {
			this.error = problem;
			return false;
		}
		try {
			const ready = await this.#upload(photos, progress);
			if (!ready) return false;
			await this.#applyWithPictures(addWrites(this.did, album, ready), ready);
			return true;
		} catch (e) {
			console.warn('Photos add', e);
			this.error = this.#sayWhy(e);
			return false;
		}
	}

	/** Delete one of the member's albums, with everything of theirs that goes with it. */
	async deleteAlbum(album: Album): Promise<boolean> {
		if (album.repo !== this.did) return false;
		const writes: Write[] = ownedBy(album, this.recs.values()).map(({ collection, rkey }) => ({
			$type: 'com.atproto.space.applyWrites#delete',
			collection,
			rkey
		}));
		try {
			await this.#apply(writes);
			this.error = null;
			return true;
		} catch (e) {
			console.warn('Photos delete', e);
			this.error = this.#sayWhy(e);
			return false;
		}
	}

	/** Favourite an album, or take the favourite back. */
	async fave(album: Album): Promise<boolean> {
		if (album.myFave) return this.#remove(GRAIN.collections.favorite, album.myFave.rkey);
		return this.#create(faveRecord(album.uri));
	}

	/** Comment on an album: on one of its photos if `focus`, answering another comment if `replyTo`. */
	comment(
		album: Album,
		text: string,
		about: { focus?: string | null; replyTo?: string | null } = {}
	) {
		return this.#create(commentRecord(album.uri, text, about));
	}

	uncomment(rkey: string) {
		return this.#remove(GRAIN.collections.comment, rkey);
	}

	async #create(record: Record<string, unknown>): Promise<boolean> {
		const collection = String(record.$type);
		const rkey = tid();
		try {
			const at = await this.space.createRecord(record as AnyRecord, rkey, { validate: false });
			const said = (at as { body?: { cid?: unknown } } | undefined)?.body?.cid;
			this.recs.set(keyOf(this.did, collection, rkey), {
				repo: this.did,
				collection,
				rkey,
				value: record,
				cid: typeof said === 'string' ? said : ''
			});
			this.opening.show();
			this.noteWriters();
			this.error = null;
			this.refresh();
			return true;
		} catch (e) {
			console.warn('Photos write', e);
			this.error = this.#sayWhy(e);
			return false;
		}
	}

	async #remove(collection: string, rkey: string): Promise<boolean> {
		const key = keyOf(this.did, collection, rkey);
		const before = this.recs.get(key);
		this.recs.delete(key);
		this.opening.show();
		try {
			await this.space.deleteRecord(collection as AnyRecord['$type'], rkey);
			this.refresh();
			return true;
		} catch (e) {
			console.warn('Photos delete', e);
			if (before) this.recs.set(key, before);
			this.opening.show();
			this.error = this.#sayWhy(e);
			return false;
		}
	}
}
