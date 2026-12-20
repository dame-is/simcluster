/**
 * What a forum post's words are made of, for showing them: plain text,
 * links, and mentions of members of the group.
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

export type Piece =
	| { kind: 'text'; text: string }
	| { kind: 'link'; text: string; href: string }
	| { kind: 'mention'; text: string; did: string; handle: string };

/**
 * `text` in pieces. `members` maps each member's handle, in lower case, to
 * their DID (membersByHandle in ./mentions.ts makes it).
 */
export function pieces(text: string, members: ReadonlyMap<string, string>): Piece[] {
	const out: Piece[] = [];
	const plain = (words: string) => {
		if (!words) return;
		const last = out[out.length - 1];
		if (last?.kind === 'text') last.text += words;
		else out.push({ kind: 'text', text: words });
	};
	let cursor = 0;
	for (const span of detect(text)) {
		const words = text.slice(span.start, span.end);
		if (span.kind === 'link') {
			const href = safeUrl(span.uri);
			if (!href) continue;
			plain(text.slice(cursor, span.start));
			out.push({ kind: 'link', text: words, href });
		} else if (span.kind === 'mention') {
			const did = members.get(span.handle.toLowerCase());
			if (!did) continue;
			plain(text.slice(cursor, span.start));
			out.push({ kind: 'mention', text: words, did, handle: span.handle.toLowerCase() });
		} else {
			continue;
		}
		cursor = span.end;
	}
	plain(text.slice(cursor));
	return out;
}
