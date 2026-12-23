/**
 * Pictures kept in one of the group's spaces, as the page shows them. The
 * Photos room's pool (src/lib/photos/space.svelte.ts) has one of these, and
 * so do the rooms, for the pictures that go with a line of chat
 * (./rooms.svelte.ts).
 *
 * A picture in a space is a blob that only a member may read, so it can't be
 * shown by address as a public picture is. Each is fetched from its author's
 * server with the space's credential, checked against its CID, and shown
 * from memory (src/lib/photos/Picture.svelte holds one while it is on
 * screen). A few are kept after they go off screen, so that going back to
 * where they were doesn't fetch them all again. Which types are shown is in
 * ./pictures.ts.
 */

import { pictureType } from './pictures.ts';

/** Pictures fetched at once. */
const FETCHES = 3;
/** Pictures kept in memory once off screen. */
const KEEP_UNSEEN = 40;

/** A picture from a space, as it is shown: from memory once fetched. */
export class Picture {
	url = $state<string | null>(null);
	failed = $state(false);
	holds = 0;
	used = 0;
	loading = false;
}

/** What fetches a picture's bytes from its author's server: whose repo it is in, and its CID. */
export type FetchPicture = (repo: string, cid: string) => Promise<Uint8Array>;

/** What src/lib/photos/Picture.svelte asks of wherever its picture is kept. */
export type PictureSource = Pick<Pictures, 'hold' | 'release'>;

type Wanted = { key: string; repo: string; cid: string; mime: string };

export class Pictures {
	#fetch: FetchPicture;
	/** What to call them in the console. */
	#name: string;
	#pictures = new Map<string, Picture>();
	#queue: Wanted[] = [];
	#fetching = 0;
	#closed = false;

	constructor(fetch: FetchPicture, name: string) {
		this.#fetch = fetch;
		this.#name = name;
	}

	/** Let every picture go, and fetch no more: the space has closed. */
	close() {
		this.#closed = true;
		for (const picture of this.#pictures.values())
			if (picture.url) URL.revokeObjectURL(picture.url);
		this.#pictures.clear();
		this.#queue = [];
	}

	/**
	 * A picture from the space, fetched if it isn't in memory, and kept while
	 * held. Give it back with `release` once it's off screen. One that
	 * couldn't be fetched is tried again the next time it is wanted, once
	 * nothing holds it.
	 */
	hold(repo: string, cid: string, mime: string): Picture {
		const key = `${repo} ${cid}`;
		let picture = this.#pictures.get(key);
		if (!picture) {
			picture = new Picture();
			this.#pictures.set(key, picture);
		}
		if (!picture.holds) picture.failed = false;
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

	/** Put a picture in memory as it was just uploaded, so it shows without fetching it back. */
	keep(repo: string, cid: string, blob: Blob) {
		if (this.#closed) return;
		const key = `${repo} ${cid}`;
		const picture = this.#pictures.get(key) ?? new Picture();
		if (picture.url) URL.revokeObjectURL(picture.url);
		picture.url = URL.createObjectURL(blob);
		picture.failed = false;
		picture.used = performance.now();
		this.#pictures.set(key, picture);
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

	async #fetchPicture({ key, repo, cid, mime }: Wanted) {
		const picture = this.#pictures.get(key);
		if (!picture) return;
		try {
			const body = (await this.#fetch(repo, cid)) as Uint8Array<ArrayBuffer>;
			if (this.#closed) return;
			const type = pictureType(mime);
			if (type) picture.url = URL.createObjectURL(new Blob([body], { type }));
			else picture.failed = true;
		} catch (e) {
			console.warn(`${this.#name} picture`, repo, cid, e);
			picture.failed = true;
		} finally {
			picture.loading = false;
			this.#trim();
		}
	}
}
