/**
 * What a line of chat or a forum post is made of, for showing it: plain
 * text, links, and mentions of members of the group; in the chat, calls to
 * it (`@@handle`, ./summons.ts); and links to somewhere on this site, which
 * are spots (./spots.ts).
 *
 * Links and mentions are found the way the Bluesky composer finds them
 * (src/lib/bluesky/richtext.ts), so "example.com" is a link and "e.g." is
 * not, wherever someone writes it on the site. Nothing is stored about
 * them: the words are the record, and they are read again each time. A
 * mention is marked only when its handle belongs to a member now, so
 * someone outside the group, or a member who has since changed their
 * handle, reads as plain text. Hashtags stay plain: the forum has nowhere
 * for them to go.
 *
 * Pure, so it can be tested without a browser.
 */

import { detect } from '#lib/bluesky/richtext.ts';
import { safeUrl } from '#lib/data/text.ts';
import { spotOf, type Spot } from './spots.ts';

export type Piece =
	| { kind: 'text'; text: string }
	| { kind: 'link'; text: string; href: string }
	| { kind: 'spot'; text: string; href: string; spot: Spot }
	| { kind: 'mention'; text: string; did: string; handle: string; summon?: true };

/**
 * A call's `@@` where a mention could start, before a handle. Read as a
 * space and an `@`, which is as long, the call is found where Bluesky's
 * pattern finds a mention, and the `@` before it makes it a call.
 */
const CALL = /(^|[\s(])@@(?=[a-zA-Z0-9])/g;

/**
 * `text` in pieces. `members` maps each member's handle, in lower case, to
 * their DID (membersByHandle in ./mentions.ts makes it). With `summons`, a
 * member's handle after `@@` is a mention that calls them (the chat's);
 * without, it stays plain text. A link to one of `homes`, this site's own
 * origins, is a spot where it goes to a place on the site.
 */
export function pieces(
	text: string,
	members: ReadonlyMap<string, string>,
	{ summons = false, homes = [] }: { summons?: boolean; homes?: readonly string[] } = {}
): Piece[] {
	const out: Piece[] = [];
	const plain = (words: string) => {
		if (!words) return;
		const last = out[out.length - 1];
		if (last?.kind === 'text') last.text += words;
		else out.push({ kind: 'text', text: words });
	};
	let cursor = 0;
	const seen = summons ? text.replace(CALL, (_, lead: string) => `${lead} @`) : text;
	for (const span of detect(seen)) {
		const summon = summons && span.kind === 'mention' && text.startsWith('@@', span.start - 1);
		const start = summon ? span.start - 1 : span.start;
		const words = text.slice(start, span.end);
		if (span.kind === 'link') {
			const href = safeUrl(span.uri);
			if (!href) continue;
			plain(text.slice(cursor, span.start));
			const spot = homes.length ? spotOf(href, homes) : null;
			out.push(
				spot ? { kind: 'spot', text: words, href, spot } : { kind: 'link', text: words, href }
			);
		} else if (span.kind === 'mention') {
			const did = members.get(span.handle.toLowerCase());
			if (!did) continue;
			plain(text.slice(cursor, start));
			const handle = span.handle.toLowerCase();
			out.push({ kind: 'mention', text: words, did, handle, ...(summon ? { summon } : {}) });
		} else {
			continue;
		}
		cursor = span.end;
	}
	plain(text.slice(cursor));
	return out;
}

/**
 * A facet as a record keeps it (`app.bsky.richtext.facet`): a range of the
 * text in UTF-8 bytes, and what is there. Posts and comments from redth.at
 * carry these (src/lib/redthat/), written by whichever app wrote them.
 */
export type RichFacet = {
	index: { byteStart: number; byteEnd: number };
	features: readonly (
		| { $type: 'app.bsky.richtext.facet#link'; uri: string }
		| { $type: 'app.bsky.richtext.facet#mention'; did: string }
		| { $type: 'app.bsky.richtext.facet#tag'; tag: string }
	)[];
};

/**
 * `text` in pieces, as its facets mark it rather than as it reads: where a
 * record says what is a link and what a mention, that is what it is, the
 * way Bluesky shows a post. So a link shown shortened goes where its facet
 * says, and a mention is of the account the facet names, member or not,
 * even if they have since changed their handle. A facet that overlaps one
 * before it, falls outside the text or splits a character is left out, as
 * is a link that isn't http(s). Tags stay plain, as they do in the forum.
 */
export function facetPieces(
	text: string,
	facets: readonly RichFacet[],
	{ homes = [] }: { homes?: readonly string[] } = {}
): Piece[] {
	const encoder = new TextEncoder();
	const decoder = new TextDecoder();
	const bytes = encoder.encode(text);
	const out: Piece[] = [];
	const plain = (b: Uint8Array) => {
		const words = decoder.decode(b);
		if (!words) return;
		const last = out[out.length - 1];
		if (last?.kind === 'text') last.text += words;
		else out.push({ kind: 'text', text: words });
	};
	/** Whether a byte offset starts a character, rather than falling inside one. */
	const onEdge = (at: number) => at === bytes.length || (bytes[at] & 0xc0) !== 0x80;
	let cursor = 0;
	const ordered = [...facets].sort((a, b) => a.index.byteStart - b.index.byteStart);
	for (const facet of ordered) {
		const { byteStart: start, byteEnd: end } = facet.index;
		if (start < cursor || end <= start || end > bytes.length) continue;
		if (!onEdge(start) || !onEdge(end)) continue;
		const words = decoder.decode(bytes.subarray(start, end));
		let piece: Piece | null = null;
		for (const feature of facet.features) {
			if (feature.$type === 'app.bsky.richtext.facet#link') {
				const href = /^https?:\/\//i.test(feature.uri) ? safeUrl(feature.uri) : null;
				if (!href) continue;
				const spot = homes.length ? spotOf(href, homes) : null;
				piece = spot
					? { kind: 'spot', text: words, href, spot }
					: { kind: 'link', text: words, href };
				break;
			}
			if (feature.$type === 'app.bsky.richtext.facet#mention' && feature.did.startsWith('did:')) {
				const handle = words.replace(/^@/, '').toLowerCase();
				piece = { kind: 'mention', text: words, did: feature.did, handle };
				break;
			}
		}
		if (!piece) continue;
		plain(bytes.subarray(cursor, start));
		out.push(piece);
		cursor = end;
	}
	plain(bytes.subarray(cursor));
	return out;
}
