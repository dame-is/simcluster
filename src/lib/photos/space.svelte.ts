/**
 * The group's Grain pool, read and written as the signed-in member, the
 * way the Rainshare board is (src/lib/rainshare/space.svelte.ts): the
 * group's host keeps the list of who has written and decides who may read;
 * each member's records are in their own repo, kept by their own server.
 * This asks the host now and then which repos changed and pulls those. It
 * is loaded only when a member opens the Photos room.
 *
 * The records are Grain's (./album.ts), so an album made here is a gallery
 * on grain.social too, once the group has connected Grain, and one made on
 * Grain shows here.
 *
 * The pictures themselves are blobs in the space: only a member may read
 * them, so they can't be shown by address as a public picture is. Each is
 * fetched from its author's server with the space's credential, checked
 * against its CID, and shown from memory (./Picture.svelte holds one while
 * it is on screen). A few are kept after they go off screen, so that going
 * back to an album doesn't fetch them all again.
 */

import type { OAuthSession } from '@atproto/oauth-client-browser';
import { SpaceClient, type SpaceWriteOperationHelper } from '@atproto/lex-space';
import type { Cid } from '@atproto/lex-data';
import { l } from '@atproto/lex-schema';
import { GRAIN } from '#lib/atproto/config.ts';
import { missingScope, notAllowed, uploadBlob } from '#lib/atproto/xrpc.ts';
import { tid } from '#lib/atproto/tid.ts';
import { clock } from '#lib/data/clock.svelte.ts';
import { prepareImage } from '#lib/bluesky/images.ts';
import { albumsFrom, blobOf, idOf, ownedBy, type Album, type Raw } from './album.ts';
import {
	addProblem,
	addWrites,
	albumWrites,
	commentRecord,
	faveRecord,
	type BlobRef,
	type Write
} from './draft.ts';

/**
 * `opening`: the first read. `live`: reading and writing. `missing`: the
 * group has no Grain pool, or does not let this member read it. `denied`:
 * this sign-in may not use it. `error`: the last read failed; it is tried
 * again.
 */
export type PoolStatus = 'opening' | 'live' | 'missing' | 'denied' | 'error';

const EVERY_MS = 20_000;
const BACKOFF_MS = 90_000;
const LANES = 4;
/** Pictures fetched at once. */
const FETCHES = 3;
/** Pictures kept in memory once off screen. */
const KEEP_UNSEEN = 40;

/** Grain's pool type. Its collections are left out: the records are checked when read (./album.ts). */
const SCHEMA = l.space('literal:self', GRAIN.type, []);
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

/** A picture from the pool, as it is shown: from memory once fetched. */
export class Picture {
	url = $state<string | null>(null);
	failed = $state(false);
	holds = 0;
	used = 0;
	loading = false;
}

/** A photo to go into a new album: the file picked, and what's said of it. */
export type Pick = { file: File; alt: string };

/** A picked photo once uploaded: its blob, its size and description, and the member's own copy. */
type Uploaded = { blob: BlobRef; width: number; height: number; alt: string; local: Blob };

export class PhotoSpace {
	status = $state<PoolStatus>('opening');
	error = $state<string | null>(null);
	/** Why, when `denied`: the pool doesn't let this site in, or the sign-in doesn't allow the room. */
	denied = $state<'app' | 'sign-in' | null>(null);
	/** A write was refused for want of the room's permission, though reading works: the room asks for it again. */
	mustAllow = $state(false);
	/** Everyone who has written in the pool, for the block and mute veil. */
	writers = $state.raw<string[]>([]);
	readonly did: string;

	#session: OAuthSession;
	#space: Space;
	#recs = new Map<string, Raw>();
	#cids = new Map<string, Cid>();
	#heads = new Map<string, Head>();
	#retry = new Set<string>();
	#cursor: string | undefined;
	#version = $state(0);
	#closed = false;
	#running = false;
	#failures = 0;
	#timer: ReturnType<typeof setTimeout> | undefined;

	#pictures = new Map<string, Picture>();
	#queue: { key: string; repo: string; cid: string; mime: string }[] = [];
	#fetching = 0;

	constructor(session: OAuthSession) {
		this.did = session.did;
		this.#session = session;
		const agent = {
			did: session.did,
			fetchHandler: (path: `/${string}`, init: RequestInit) => session.fetchHandler(path, init)
		};
		this.#space = SpaceClient.openSpace(SCHEMA, GRAIN.space, { agent });
		document.addEventListener('visibilitychange', this.#onVisibility);
		void this.#sync();
	}

	/** The albums, rebuilt when a record changes. */
	albums = $derived.by<Album[]>(() => {
		void this.#version;
		return albumsFrom(this.#recs.values(), { viewer: this.did, now: clock.now });
	});

	close() {
		this.#closed = true;
		clearTimeout(this.#timer);
		document.removeEventListener('visibilitychange', this.#onVisibility);
		for (const picture of this.#pictures.values())
			if (picture.url) URL.revokeObjectURL(picture.url);
		this.#pictures.clear();
		this.#queue = [];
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
								console.warn('Photos pull', repo, e);
								this.#retry.add(repo);
							}
						);
					}
				})
			);
			this.#cursor = top;
			if (this.#closed) return;
			this.#noteWriters();
			this.status = 'live';
			this.error = null;
			this.#failures = 0;
		} catch (e) {
			if (this.#closed) return;
			console.warn('Photos', e);
			const { error, status } = codeOf(e);
			if (error === 'SpaceNotFound' || error === 'SpaceDeleted' || notAllowed(error)) {
				this.status = 'missing';
				this.close();
				return;
			}
			if (error === 'AppNotAuthorized' || missingScope(error) || status === 403) {
				this.status = 'denied';
				this.denied = error === 'AppNotAuthorized' ? 'app' : 'sign-in';
				this.close();
				return;
			}
			this.#failures++;
			if (this.status !== 'live') this.status = 'error';
			this.error = 'The photos could not be read just now. Trying again.';
		} finally {
			this.#running = false;
			this.#schedule();
		}
	}

	#noteWriters() {
		const repos = new Set<string>();
		for (const raw of this.#recs.values()) repos.add(raw.repo);
		const list = [...repos].sort();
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

	/* ── Pictures ── */

	/**
	 * A picture from the pool, fetched if it isn't in memory, and kept
	 * while held. Give it back with `release` once it's off screen.
	 */
	hold(repo: string, cid: string, mime: string): Picture {
		const key = `${repo} ${cid}`;
		let picture = this.#pictures.get(key);
		if (!picture) {
			picture = new Picture();
			this.#pictures.set(key, picture);
		}
		picture.holds++;
		picture.used = performance.now();
		if (!picture.url && !picture.loading && !picture.failed && !this.#closed) {
			picture.loading = true;
			this.#queue.push({ key, repo, cid, mime });
			this.#pump();
		}
		return picture;
	}

	release(repo: string, cid: string) {
		const key = `${repo} ${cid}`;
		const picture = this.#pictures.get(key);
		if (!picture) return;
		picture.holds = Math.max(0, picture.holds - 1);
		picture.used = performance.now();
		if (!picture.holds) {
			// Not wanted any more before it was fetched: don't fetch it.
			const queued = this.#queue.findIndex((q) => q.key === key);
			if (queued >= 0) {
				this.#queue.splice(queued, 1);
				picture.loading = false;
			}
		}
		this.#trim();
	}

	/** Let go of the pictures off screen longest, past the few kept. */
	#trim() {
		const unseen = [...this.#pictures.entries()]
			.filter(([, p]) => !p.holds && !p.loading)
			.sort((a, b) => b[1].used - a[1].used);
		for (const [key, picture] of unseen.slice(KEEP_UNSEEN)) {
			if (picture.url) URL.revokeObjectURL(picture.url);
			this.#pictures.delete(key);
		}
	}

	#pump() {
		while (this.#fetching < FETCHES && this.#queue.length && !this.#closed) {
			const next = this.#queue.shift()!;
			this.#fetching++;
			void this.#fetchPicture(next).finally(() => {
				this.#fetching--;
				this.#pump();
			});
		}
	}

	async #fetchPicture({
		key,
		repo,
		cid,
		mime
	}: {
		key: string;
		repo: string;
		cid: string;
		mime: string;
	}) {
		const picture = this.#pictures.get(key);
		if (!picture) return;
		try {
			const res = await this.#space.getBlob({ repo: repo as `did:${string}:${string}`, cid });
			if (this.#closed) return;
			const body = res.body as Uint8Array<ArrayBuffer>;
			picture.url = URL.createObjectURL(new Blob([body], { type: mime }));
		} catch (e) {
			console.warn('Photos picture', repo, cid, e);
			picture.failed = true;
		} finally {
			picture.loading = false;
			this.#trim();
		}
	}

	/** Put a picture in memory as it was just uploaded, so it shows without fetching it back. */
	#keep(repo: string, cid: string, blob: Blob) {
		const key = `${repo} ${cid}`;
		const picture = this.#pictures.get(key) ?? new Picture();
		if (picture.url) URL.revokeObjectURL(picture.url);
		picture.url = URL.createObjectURL(blob);
		picture.failed = false;
		picture.used = performance.now();
		this.#pictures.set(key, picture);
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
		const out = await this.#space.applyWrites(() => ops, { validate: false });
		const results = (out as { body?: { results?: { cid?: unknown }[] } } | undefined)?.body
			?.results;
		writes.forEach((write, i) => {
			const key = keyOf(this.did, write.collection, write.rkey);
			if ('value' in write) {
				const cid = results?.[i]?.cid;
				this.#recs.set(key, {
					repo: this.did,
					collection: write.collection,
					rkey: write.rkey,
					value: write.value,
					cid: typeof cid === 'string' ? cid : ''
				});
			} else {
				this.#recs.delete(key);
			}
		});
		this.#version++;
		this.#noteWriters();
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
			const out = await uploadBlob<{ blob?: BlobRef }>(this.#session, prepared.blob);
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
			if (cid) this.#keep(this.did, cid, one.local);
		}
		this.error = null;
	}

	/**
	 * Make an album of these photos: each one uploaded, then everything
	 * written in the pool in one go. `progress` hears how many are uploaded.
	 * The new album's id comes back; null, with the reason in `error`, if
	 * something refused.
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
	 * Add these photos to one of the member's albums, after its last: each
	 * uploaded, then the photos and their items written in one go, as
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
		const writes: Write[] = ownedBy(album, this.#recs.values()).map(({ collection, rkey }) => ({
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

	/** Delete one of the member's comments. */
	uncomment(rkey: string) {
		return this.#remove(GRAIN.collections.comment, rkey);
	}

	async #create(record: Record<string, unknown>): Promise<boolean> {
		const collection = String(record.$type);
		const rkey = tid();
		try {
			const at = await this.#space.createRecord(record as AnyRecord, rkey, { validate: false });
			const said = (at as { body?: { cid?: unknown } } | undefined)?.body?.cid;
			this.#recs.set(keyOf(this.did, collection, rkey), {
				repo: this.did,
				collection,
				rkey,
				value: record,
				cid: typeof said === 'string' ? said : ''
			});
			this.#version++;
			this.#noteWriters();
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
		const before = this.#recs.get(key);
		this.#recs.delete(key);
		this.#version++;
		try {
			await this.#space.deleteRecord(collection as AnyRecord['$type'], rkey);
			this.refresh();
			return true;
		} catch (e) {
			console.warn('Photos delete', e);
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
