/**
 * A post's text and its facets: the links, mentions and tags in it. Facets
 * point into the text by UTF-8 byte, not by character, so an emoji before a
 * link moves the link by four. Pure, so it can be tested without a browser.
 */

import type { Facet } from './types.ts';

export type Segment =
	| { kind: 'text'; text: string }
	| { kind: 'link'; text: string; url: string }
	| { kind: 'mention'; text: string; did: string }
	| { kind: 'tag'; text: string; tag: string };

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

/** A link a post may carry: http or https, with a host. Anything else stays text. */
export function webLink(raw: string): string | null {
	try {
		const url = new URL(raw);
		return (url.protocol === 'https:' || url.protocol === 'http:') && url.hostname
			? url.href
			: null;
	} catch {
		return null;
	}
}

/**
 * The text cut where its facets start and end. A facet that falls outside
 * the text, splits a character, overlaps the one before it, or names a link
 * that isn't a web address is left as plain text.
 */
export function segments(text: string, facets: readonly Facet[] | undefined): Segment[] {
	const bytes = encoder.encode(text);
	const cut = (from: number, to: number) => decoder.decode(bytes.subarray(from, to));
	const sorted = [...(facets ?? [])]
		.filter((f) => f && f.index && Number.isInteger(f.index.byteStart))
		.sort((a, b) => a.index.byteStart - b.index.byteStart);

	const out: Segment[] = [];
	let at = 0;
	const plain = (to: number) => {
		if (to > at) out.push({ kind: 'text', text: cut(at, to) });
	};

	for (const facet of sorted) {
		const { byteStart: start, byteEnd: end } = facet.index;
		if (start < at || end <= start || end > bytes.length) continue;
		let piece: string;
		try {
			piece = cut(start, end);
			// Both edges must fall between characters.
			cut(at, start);
		} catch {
			continue;
		}
		const segment = segmentFor(piece, facet);
		if (!segment) continue;
		plain(start);
		out.push(segment);
		at = end;
	}
	try {
		plain(bytes.length);
	} catch {
		out.push({ kind: 'text', text: new TextDecoder().decode(bytes.subarray(at)) });
	}
	return out;
}

function segmentFor(text: string, facet: Facet): Segment | null {
	for (const feature of facet.features ?? []) {
		switch (feature?.$type) {
			case 'app.bsky.richtext.facet#link': {
				const url = typeof feature.uri === 'string' ? webLink(feature.uri) : null;
				if (url) return { kind: 'link', text, url };
				break;
			}
			case 'app.bsky.richtext.facet#mention':
				if (typeof feature.did === 'string' && feature.did.startsWith('did:'))
					return { kind: 'mention', text, did: feature.did };
				break;
			case 'app.bsky.richtext.facet#tag':
				if (typeof feature.tag === 'string' && feature.tag)
					return { kind: 'tag', text, tag: feature.tag };
				break;
		}
	}
	return null;
}

/**
 * A link's text as a post shows it: no scheme, and long addresses cut short,
 * the way Bluesky's own app writes them when it makes the facet.
 */
export function shortLink(url: string, max = 32): string {
	const bare = url.replace(/^https?:\/\//, '').replace(/^www\./, '');
	return bare.length > max ? `${bare.slice(0, max - 1)}…` : bare;
}

/** How long a post is, the way Bluesky counts it: in graphemes, what a reader sees as one character. */
export function graphemes(text: string): number {
	if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
		let n = 0;
		for (const _ of new Intl.Segmenter().segment(text)) n++;
		return n;
	}
	return [...text].length;
}

/** The longest post Bluesky takes, in graphemes. */
export const MAX_GRAPHEMES = 300;

/** A mention found while writing, before its handle has been looked up. */
export type Found =
	| { kind: 'link'; start: number; end: number; url: string }
	| { kind: 'tag'; start: number; end: number; tag: string }
	| { kind: 'mention'; start: number; end: number; handle: string };

const byteAt = (text: string, index: number) => encoder.encode(text.slice(0, index)).length;

/** What the end of a link loses: a full stop, a comma, a closing bracket it didn't open. */
function trimLink(raw: string): string {
	let url = raw.replace(/[.,;:!?'"]+$/, '');
	if (url.endsWith(')') && !url.includes('(')) url = url.slice(0, -1);
	return url;
}

/**
 * The links, mentions and tags in something being written, with where each
 * sits in bytes. Links need their scheme (https://), so a word with a dot in
 * it is never taken for one. Mentions come back as handles, for the caller
 * to look up.
 */
export function detect(text: string): Found[] {
	const found: Found[] = [];

	for (const match of text.matchAll(/(^|[\s(])(https?:\/\/[^\s]+)/gi)) {
		const index = (match.index ?? 0) + match[1].length;
		const raw = trimLink(match[2]);
		const url = webLink(raw);
		if (url)
			found.push({
				kind: 'link',
				start: byteAt(text, index),
				end: byteAt(text, index + raw.length),
				url
			});
	}

	for (const match of text.matchAll(/(^|[\s(])@([a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+)/g)) {
		const index = (match.index ?? 0) + match[1].length;
		const handle = match[2].replace(/\.+$/, '');
		if (!/\.[a-zA-Z]{2,}$/.test(handle)) continue;
		found.push({
			kind: 'mention',
			start: byteAt(text, index),
			end: byteAt(text, index + handle.length + 1),
			handle: handle.toLowerCase()
		});
	}

	for (const match of text.matchAll(/(^|\s)[#＃]([^\s#＃]+)/gu)) {
		const index = (match.index ?? 0) + match[1].length;
		const tag = match[2].replace(/\p{P}+$/u, '');
		// A tag is not only a number (#1), and Bluesky keeps them to 64 characters.
		if (!tag || /^\d+$/.test(tag) || [...tag].length > 64) continue;
		found.push({
			kind: 'tag',
			start: byteAt(text, index),
			end: byteAt(text, index + 1 + tag.length),
			tag
		});
	}

	return found.sort((a, b) => a.start - b.start);
}

/** Facets from what `detect` found, with each mention's handle swapped for the DID it was found to be. */
export function facetsFor(found: readonly Found[], dids: ReadonlyMap<string, string>): Facet[] {
	const facets: Facet[] = [];
	for (const item of found) {
		const index = { byteStart: item.start, byteEnd: item.end };
		if (item.kind === 'link')
			facets.push({ index, features: [{ $type: 'app.bsky.richtext.facet#link', uri: item.url }] });
		else if (item.kind === 'tag')
			facets.push({ index, features: [{ $type: 'app.bsky.richtext.facet#tag', tag: item.tag }] });
		else {
			const did = dids.get(item.handle);
			if (did)
				facets.push({ index, features: [{ $type: 'app.bsky.richtext.facet#mention', did }] });
		}
	}
	return facets;
}
