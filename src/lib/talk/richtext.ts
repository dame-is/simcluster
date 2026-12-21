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
