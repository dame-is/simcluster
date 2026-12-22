/**
 * Announcements: what the site's announcers (ANNOUNCERS in
 * src/lib/atproto/config.ts) want everyone who visits to see. Each is a
 * public `net.simcluster.announcement` record in its author's own repo, so a
 * visitor's browser reads it from the author's server like any public
 * record, signed in or not.
 *
 * This says what one is, makes notifications of them and checks what an
 * announcer writes. Reading a server's answer and building the record are in
 * ./announce.ts, which is fetched when they are needed. Pure, so it can be
 * tested without a network.
 */

import { bytes, cleanText, graphemes, safeUrl } from '#lib/data/text.ts';
import type { Note, Who } from './notes.ts';

export type Announcement = {
	uri: string;
	did: string;
	rkey: string;
	text: string;
	/** Where to read more: an https address or a path on this site, or null. */
	link: string | null;
	/** When it stops being shown, or null for until its author takes it down. */
	until: number | null;
	at: number;
};

/** The most characters (graphemes) an announcement may have, as its lexicon says. */
export const ANNOUNCEMENT_MAX = 600;

/** How many of each announcer's latest are read. */
export const PER_ANNOUNCER = 20;

/**
 * Announcements as notifications, newest first. `who` names their authors,
 * and `dismissed` has the addresses of those the person has dismissed
 * (./dismissed.ts).
 */
export function announcementNotes(
	list: readonly Announcement[],
	who: (did: string) => Who,
	dismissed: readonly string[] = []
): Note[] {
	return [...list]
		.sort((a, b) => b.at - a.at)
		.map((one) => ({
			id: `announcement ${one.uri}`,
			source: 'announcement',
			kind: 'announcement',
			at: one.at,
			who: [who(one.did)],
			count: 1,
			verb: 'announced',
			quote: one.text,
			href: one.link ?? undefined,
			personal: true,
			...(dismissed.includes(one.uri) ? { dismissed: true } : {})
		}));
}

/** Why an announcement can't be posted as written, in words for the announcer, or null when it can. */
export function announcementProblem(text: string, link: string, until: number | null, now: number) {
	const clean = cleanText(text, 10_000);
	if (!clean) return 'Write something to announce.';
	if (graphemes(clean) > ANNOUNCEMENT_MAX) {
		return `That’s ${graphemes(clean)} characters. An announcement can have ${ANNOUNCEMENT_MAX}.`;
	}
	// The lexicon also holds it to 3,000 bytes, which only a lot of emoji reach.
	if (bytes(clean) > 3000) return 'That’s too long to announce.';
	if (link.trim() && !safeUrl(link)) {
		return 'The link has to be a web address (https://…) or a path on this site (/polls).';
	}
	if (until !== null && !(until > now)) return 'Pick an end that is still to come.';
	return null;
}
