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
