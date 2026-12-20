/**
 * Editing a post that is already on Bluesky.
 *
 * A post is a record, and its author's server lets them write a new version
 * of it (com.atproto.repo.putRecord). Whether anyone sees the new version is
 * up to the AppView. Bluesky's added edits in late 2026 (`editedAt` on
 * app.bsky.feed.defs#postView), and its reference AppView takes an edit only
 * when:
 *
 * - it is the post's first edit (one edit per post),
 * - it comes within five minutes of when the AppView took the post in, and
 * - it changes only the text, its languages, the pictures' descriptions,
 *   and content warnings (which may be added but not taken off). The
 *   mentions, links and tags have to stay the same ones, in the same order,
 *   though they may move with the words around them. The embed, the reply
 *   and the time it was written may not change.
 *
 * An edit outside those rules is still written to the author's repo, but
 * the AppView ignores it, so Bluesky goes on showing the old version while
 * the repo holds the new one. So the composer checks the same rules first
 * and refuses rather than write such an edit. `editProblem` is a copy of the
 * AppView's check (packages/bsky/src/data-plane/server/indexing/post-edit.ts
 * in bluesky-social/atproto, MIT or Apache-2.0).
 */

import type { PostRecord } from './post.ts';
import { detect, facets, prepare, toShortUrl, type Facet } from './richtext.ts';

/** How long after it is taken in a post can be edited, by the AppView's rule. */
export const EDIT_WINDOW_MS = 5 * 60_000;

/**
 * How long the composer offers an edit, counted from when the post was
 * written. Less than the window, which runs from when the AppView took the
 * post in (a little later), so that a slow network or clock does not send an
 * edit just too late to be shown.
 */
export const EDIT_OFFER_MS = 4 * 60_000 + 30_000;

/** Whether a post written at `createdAt` can still be offered for editing at `now`. */
export const canStillEdit = (createdAt: string, now = Date.now()) => {
	const at = Date.parse(createdAt);
	return Number.isFinite(at) && now - at < EDIT_OFFER_MS && now - at > -60_000;
};

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

/** The parts of a record an edit may not change, with the editable parts taken out. */
function fixedParts(record: Json): unknown {
	const tree = structuredClone(record);
	delete tree.$type;
	delete tree.text;
	delete tree.langs;
	delete tree.labels;
	if (Array.isArray(tree.facets)) {
		for (const facet of tree.facets) if (isObject(facet)) delete facet.index;
	}
	dropDeep(tree, 'alt');
	return prune(tree);
}

function dropDeep(value: unknown, key: string) {
	if (Array.isArray(value)) for (const child of value) dropDeep(child, key);
	else if (isObject(value)) {
		delete value[key];
		for (const child of Object.values(value)) dropDeep(child, key);
	}
}

function prune(value: unknown): unknown {
	if (Array.isArray(value)) {
		const values = value.map(prune);
		return values.length ? values : undefined;
	}
	if (isObject(value)) {
		for (const [key, child] of Object.entries(value)) {
			const pruned = prune(child);
			if (pruned === undefined) delete value[key];
			else value[key] = pruned;
		}
		return Object.keys(value).length ? value : undefined;
	}
	return value;
}

/** The path of the first difference between two values, or null when they are the same. */
function difference(a: unknown, b: unknown, path: string[] = []): string | null {
	if (a === undefined || b === undefined) return a === b ? null : path.join('.') || 'record';
	if (Array.isArray(a)) {
		if (!Array.isArray(b) || a.length !== b.length) return path.join('.') || 'record';
		for (let i = 0; i < a.length; i++) {
			const found = difference(a[i], b[i], [...path, String(i)]);
			if (found) return found;
		}
		return null;
	}
	if (isObject(a)) {
		if (!isObject(b)) return path.join('.') || 'record';
		for (const key of Object.keys(a).sort()) {
			const found = difference(a[key], b[key], [...path, key]);
			if (found) return found;
		}
		for (const key of Object.keys(b).sort()) {
			if (!(key in a)) return [...path, key].join('.');
		}
		return null;
	}
	return Object.is(a, b) ? null : path.join('.') || 'record';
}

function labelValues(record: Json): Set<string> {
	const labels = record.labels;
	if (!isObject(labels) || !Array.isArray(labels.values)) return new Set();
	return new Set(
		labels.values.flatMap((label) =>
			isObject(label) && typeof label.val === 'string' ? [label.val] : []
		)
	);
}

/**
 * Why the AppView would ignore `next` as an edit of `previous`, as the path
 * of the first part that may not change ('facets', 'embed', …), or null
 * when the edit is one it takes. The time limits are checked elsewhere.
 */
export function editProblem(previous: unknown, next: unknown): string | null {
	const a = JSON.parse(JSON.stringify(previous));
	const b = JSON.parse(JSON.stringify(next));
	if (!isObject(a) || !isObject(b)) return 'record';
	const found = difference(fixedParts(a), fixedParts(b));
	if (found) return found;
	const kept = labelValues(b);
	for (const label of labelValues(a)) if (!kept.has(label)) return 'labels';
	return null;
}

/** The problem in words, for the person editing. */
export function editProblemWords(path: string): string {
	if (path === 'facets' || path.startsWith('facets.')) {
		return 'An edit can’t add or take away mentions, links or tags, or change where they point. Change the words around them, or delete the post and write it again.';
	}
	if (path === 'labels') return 'An edit can add a content warning but can’t take one off.';
	return 'An edit can only change the words and the pictures’ descriptions.';
}

/** For each string index, its UTF-8 byte offset; and back again. */
function offsets(text: string) {
	const toChar = new Map<number, number>();
	let b = 0;
	for (let i = 0; i < text.length;) {
		toChar.set(b, i);
		const code = text.codePointAt(i)!;
		b += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
		i += code > 0xffff ? 2 : 1;
	}
	toChar.set(b, text.length);
	return (byte: number) => toChar.get(byte);
}

/** JSON with each object's keys in order, so that two apps' key orders compare equal. */
function canonical(value: unknown): string {
	if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
	if (isObject(value)) {
		const keys = Object.keys(value).sort();
		return `{${keys.map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
	}
	return JSON.stringify(value) ?? 'null';
}

const features = (list: readonly Facet[] | undefined) =>
	canonical(
		[...(list ?? [])]
			.sort((x, y) => x.index.byteStart - y.index.byteStart)
			.map((facet) => facet.features)
	);

function imagesOf(record: PostRecord) {
	const embed = record.embed;
	if (embed?.$type === 'app.bsky.embed.images') return embed.images;
	if (
		embed?.$type === 'app.bsky.embed.recordWithMedia' &&
		embed.media.$type === 'app.bsky.embed.images'
	) {
		return embed.media.images;
	}
	return [];
}

/** A post opened for editing: its text as it would have been typed, with links in full, and what goes with it. */
export type Opened = {
	raw: string;
	/** The DID each mentioned handle pointed to, so the same mentions come out again. */
	dids: Map<string, string>;
	alts: string[];
};

/**
 * Open a post for editing, or say why it can't be edited here. The text is
 * the post's own, with each shortened link written out in full again, so
 * that writing it back makes the same links. A post whose mentions, links
 * or tags would not come out the same that way (a link on words other than
 * its address, as some apps make) can't be edited without changing them,
 * which an edit may not do.
 */
export function openForEdit(record: PostRecord): Opened | { error: string } {
	const text = record.text ?? '';
	const charAt = offsets(text);
	const dids = new Map<string, string>();
	const sorted = [...(record.facets ?? [])].sort((x, y) => x.index.byteStart - y.index.byteStart);
	let raw = '';
	let cursor = 0;
	for (const facet of sorted) {
		const start = charAt(facet.index.byteStart);
		const end = charAt(facet.index.byteEnd);
		if (start === undefined || end === undefined || start < cursor || end < start) {
			return { error: 'This post’s links and mentions can’t be read here, so it can’t be edited.' };
		}
		const words = text.slice(start, end);
		raw += text.slice(cursor, start);
		const feature = facet.features[0];
		if (feature?.$type === 'app.bsky.richtext.facet#link') {
			// Words that make the same link as they stand (example.com) stay as written.
			const typed = detect(words);
			const same =
				typed.length === 1 &&
				typed[0].kind === 'link' &&
				typed[0].start === 0 &&
				typed[0].end === words.length &&
				typed[0].uri === feature.uri;
			if (same) raw += words;
			else if (words === feature.uri || toShortUrl(feature.uri) === words) raw += feature.uri;
			else {
				return {
					error:
						'This post has a link on words other than its address, which this site can’t keep the same in an edit.'
				};
			}
		} else {
			if (feature?.$type === 'app.bsky.richtext.facet#mention' && words.startsWith('@')) {
				dids.set(words.slice(1).toLowerCase(), feature.did);
			}
			raw += words;
		}
		cursor = end;
	}
	raw += text.slice(cursor);

	const again = prepare(raw);
	if (features(facets(again.text, again.spans, dids)) !== features(record.facets)) {
		return {
			error:
				'This post’s mentions, links or tags wouldn’t come out the same from here, so it can’t be edited without changing them.'
		};
	}
	return { raw, dids, alts: imagesOf(record).map((image) => image.alt ?? '') };
}

/**
 * The new facets laid out as the old ones were: in the old array's order and
 * with any other keys the old ones had (some apps write `$type` on each
 * facet), with only the indexes new. The AppView compares facets by their
 * place in the array, so writing them in another order, or without a key the
 * old ones had, would be a change it refuses. When the facets themselves
 * differ, the new ones go as they are and the edit check says why.
 */
function keepShape(old: readonly Facet[], made: Facet[]): Facet[] {
	if (old.length !== made.length) return made;
	const byStart = (x: Facet, y: Facet) => x.index.byteStart - y.index.byteStart;
	const oldSorted = [...old].sort(byStart);
	const madeSorted = [...made].sort(byStart);
	if (features(oldSorted) !== features(madeSorted)) return made;
	return old.map((facet) => ({ ...facet, index: madeSorted[oldSorted.indexOf(facet)].index }));
}

/**
 * The new version of `current`: its text and the pictures' descriptions
 * changed, everything else kept. An error in words when the text is too
 * long or empty, or when the AppView would not take it as an edit.
 */
export function editedRecord(
	current: PostRecord,
	change: { raw: string; dids: ReadonlyMap<string, string>; alts: readonly string[] }
): PostRecord | { error: string } {
	const post = prepare(change.raw);
	if (post.over) return { error: 'The post is too long for Bluesky.' };
	if (!post.text && !current.embed)
		return { error: 'A post with nothing under it needs some words.' };
	const next: PostRecord = structuredClone(current);
	next.text = post.text;
	const made = facets(post.text, post.spans, change.dids);
	const kept = keepShape(current.facets ?? [], made);
	if (kept.length) next.facets = kept;
	else delete next.facets;
	imagesOf(next).forEach((image, i) => {
		image.alt = change.alts[i] ?? image.alt;
	});
	const problem = editProblem(current, next);
	return problem ? { error: editProblemWords(problem) } : next;
}
