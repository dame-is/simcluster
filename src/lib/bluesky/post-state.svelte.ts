/**
 * One post being written in the composer: its words, pictures, content
 * warnings, and what its first link becomes. A thread is a list of these.
 */

import { SvelteSet } from 'svelte/reactivity';
import type { StoredPost } from './drafts.ts';
import { target as targetFor } from './embed.ts';
import { MAX_IMAGES, prepareImage } from './images.ts';
import type { ShownPost } from './remote.ts';
import { detect, prepare } from './richtext.ts';

let ids = 0;

export type Picture = {
	id: number;
	/** The picture as it will be uploaded, already made small enough; null for one already posted (an edit). */
	blob: Blob | null;
	/** Where to show it from: an object URL, or Bluesky's copy for a post being edited ('' if none). */
	url: string;
	width: number;
	height: number;
	alt: string;
};

export class PostState {
	readonly id = ++ids;
	text = $state('');
	pictures = $state<Picture[]>([]);
	/** How many pictures are still being made ready. */
	preparing = $state(0);
	/** Content warnings, as self-label values. They go with the pictures. */
	labels = $state<string[]>([]);
	/** Links whose card or embed was taken away. */
	readonly dismissed = new SvelteSet<string>();
	/** A post quoted on purpose (composer.quote), rather than by a link in the text. */
	quote = $state.raw<ShownPost | null>(null);

	spans = $derived(detect(this.text));
	prepared = $derived(prepare(this.text));
	target = $derived(targetFor(this.spans, this.dismissed, !!this.quote));

	constructor(from?: StoredPost) {
		if (!from) return;
		this.text = from.text;
		this.labels = [...from.labels];
		for (const uri of from.dismissed) this.dismissed.add(uri);
		this.pictures = from.pictures.slice(0, MAX_IMAGES).map((p) => ({
			id: ++ids,
			blob: p.blob,
			url: p.blob ? URL.createObjectURL(p.blob) : '',
			width: p.width,
			height: p.height,
			alt: p.alt
		}));
	}

	/** What a draft keeps of it. */
	stored(): StoredPost {
		return {
			text: this.text,
			pictures: this.pictures.map(({ blob, alt, width, height }) => ({ blob, alt, width, height })),
			labels: [...this.labels],
			dismissed: [...this.dismissed]
		};
	}

	get room() {
		return MAX_IMAGES - this.pictures.length - this.preparing;
	}

	/** Make pictures ready and add them, in the order given. Says in words what could not be added. */
	async add(files: readonly Blob[]): Promise<string | null> {
		const taking = files.slice(0, Math.max(0, this.room));
		const left = files.length - taking.length;
		const problems = new Set<string>();
		this.preparing += taking.length;
		for (const file of taking) {
			try {
				const ready = await prepareImage(file);
				this.pictures.push({
					id: ++ids,
					blob: ready.blob,
					url: URL.createObjectURL(ready.blob),
					width: ready.width,
					height: ready.height,
					alt: ''
				});
			} catch (e) {
				problems.add(e instanceof Error ? e.message : 'A picture could not be added.');
			} finally {
				this.preparing -= 1;
			}
		}
		if (left > 0) {
			problems.add(
				`A post can have ${MAX_IMAGES} pictures, so ${left === 1 ? 'one was' : `${left} were`} left out.`
			);
		}
		return problems.size ? [...problems].join(' ') : null;
	}

	remove(id: number) {
		const picture = this.pictures.find((p) => p.id === id);
		if (picture?.blob) URL.revokeObjectURL(picture.url);
		this.pictures = this.pictures.filter((p) => p.id !== id);
		if (!this.pictures.length) this.labels = [];
	}

	/** Let go of the pictures' object URLs, once the post is gone. */
	release() {
		for (const picture of this.pictures) if (picture.blob) URL.revokeObjectURL(picture.url);
	}
}
