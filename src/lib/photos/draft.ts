/**
 * The records the Photos room writes, as Grain writes them: an album with
 * its photos, a favourite, and a comment. Pure, so they can be tested; the
 * writing is in ./space.svelte.ts.
 *
 * An album is written in one go, as Grain writes a gallery: each photo, the
 * gallery, and an item for each photo placing it in the gallery at its
 * position. The keys are made here, so the records can name one another
 * before any of them is written. Nothing is kept of what a picture's file
 * carried besides the picture (src/lib/bluesky/images.ts redraws it), so no
 * camera details are written, and none of where it was taken.
 */

import { GRAIN } from '#lib/atproto/config.ts';
import { tid } from '#lib/atproto/tid.ts';
import { selfLabels } from '#lib/labels/labels.ts';
import { atUri, bytes, graphemes } from './album.ts';

const C = GRAIN.collections;

/** Grain's limits for a new gallery: 1 to 20 photos, and its lexicon's for the words. */
export const MAX_PHOTOS = 20;
export const TITLE_BYTES = 100;
export const DESCRIPTION_BYTES = 1000;
/** Our own cap on a photo's description. Grain's lexicon sets none. */
export const ALT_CHARS = 2000;
/** A comment, as Grain's lexicon has it: 300 characters, 3000 bytes. */
export const COMMENT_CHARS = 300;
export const COMMENT_BYTES = 3000;

/** A blob as it goes into a record once uploaded: what uploadBlob hands back. */
export type BlobRef = { $type: 'blob'; ref: unknown; mimeType: string; size: number };

/** A photo ready to go into an album: uploaded, with its size and description. */
export type Ready = { blob: BlobRef; width: number; height: number; alt: string };

/** One write in a space's applyWrites, as `com.atproto.space.applyWrites` takes it. */
export type Write =
	| {
			$type: 'com.atproto.space.applyWrites#create';
			collection: string;
			rkey: string;
			value: Record<string, unknown>;
	  }
	| { $type: 'com.atproto.space.applyWrites#delete'; collection: string; rkey: string };

const create = (collection: string, rkey: string, value: Record<string, unknown>): Write => ({
	$type: 'com.atproto.space.applyWrites#create',
	collection,
	rkey,
	value: { $type: collection, ...value }
});

/** Why an album can't be written as it stands, or null when it can. */
export function albumProblem(album: {
	title: string;
	description: string;
	photos: number;
}): string | null {
	if (!album.title.trim()) return 'Give the album a title.';
	if (bytes(album.title.trim()) > TITLE_BYTES) return 'That title is too long.';
	if (bytes(album.description.trim()) > DESCRIPTION_BYTES) return 'That description is too long.';
	if (album.photos < 1) return 'Add at least one photo.';
	if (album.photos > MAX_PHOTOS) return `An album holds ${MAX_PHOTOS} photos at most.`;
	return null;
}

/**
 * Every record of a new album by `did`, in the order Grain writes them:
 * the photos, the gallery, then the items placing each photo, in order.
 * Returns the writes and the gallery's key.
 */
export function albumWrites(
	did: string,
	album: { title: string; description: string; warnings: string[]; photos: Ready[] },
	now = Date.now(),
	key: () => string = tid
): { writes: Write[]; rkey: string } {
	const at = new Date(now).toISOString();
	const rkey = key();
	const gallery = atUri(did, C.gallery, rkey);
	const photos = album.photos.map((photo) => ({ rkey: key(), photo }));
	const description = album.description.trim();
	return {
		rkey,
		writes: [
			...photos.map(({ rkey, photo }) =>
				create(C.photo, rkey, {
					photo: photo.blob,
					...(photo.alt.trim() ? { alt: photo.alt.trim().slice(0, ALT_CHARS) } : {}),
					aspectRatio: { width: photo.width, height: photo.height },
					createdAt: at
				})
			),
			create(C.gallery, rkey, {
				title: album.title.trim(),
				...(description ? { description } : {}),
				...(album.warnings.length ? { labels: selfLabels(album.warnings) } : {}),
				createdAt: at
			}),
			...photos.map(({ rkey: photo }, position) =>
				create(C.item, key(), {
					gallery,
					item: atUri(did, C.photo, photo),
					position,
					createdAt: at
				})
			)
		]
	};
}

/** A favourite of an album. */
export const faveRecord = (album: string, now = Date.now()) => ({
	$type: C.favorite,
	subject: album,
	createdAt: new Date(now).toISOString()
});

/** Why a comment can't be written as it stands, or null when it can. */
export function commentProblem(text: string): string | null {
	const said = text.trim();
	if (!said) return 'Write something first.';
	if (graphemes(said) > COMMENT_CHARS || bytes(said) > COMMENT_BYTES)
		return `A comment is ${COMMENT_CHARS} characters at most.`;
	return null;
}

/** A comment on an album, about one of its photos if `focus`, answering another if `replyTo`. */
export function commentRecord(
	album: string,
	text: string,
	{ focus, replyTo }: { focus?: string | null; replyTo?: string | null } = {},
	now = Date.now()
) {
	return {
		$type: C.comment,
		text: text.trim(),
		subject: album,
		...(focus ? { focus } : {}),
		...(replyTo ? { replyTo } : {}),
		createdAt: new Date(now).toISOString()
	};
}
