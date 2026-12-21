/**
 * Announcements: what the site's announcers (ANNOUNCERS in
 * src/lib/atproto/config.ts) want everyone who visits to see. Each is a
 * public `net.simcluster.announcement` record in its author's own repo, so a
 * visitor's browser reads it from the author's server like any public
 * record, signed in or not.
 *
 * This reads what a server answers, checks it, and builds the record an
 * announcer posts. Pure, so it can be tested without a network.
 */

import { ANNOUNCEMENT } from '#lib/atproto/config.ts';
import { tid } from '#lib/atproto/tid.ts';
import { cleanText, safeUrl } from '#lib/data/text.ts';
import * as lex from '#lib/lexicons/net/simcluster/announcement.ts';
import type { Note, Who } from './notes.ts';

export type Announcement = {
	/** Its at:// address. */
	uri: string;
	/** Who wrote it. */
	did: string;
	rkey: string;
	text: string;
	/** Where to read more: an https address or a path on this site, or null. */
	link: string | null;
	/** When it stops being shown, or null for until its author takes it down. */
	until: number | null;
	at: number;
};

/**
 * The most characters (graphemes) an announcement may have, and the most
 * bytes, as its lexicon says. Both can go up later but not down: a record
 * longer than the lexicon allows is left out when it is read.
 */
export const ANNOUNCEMENT_MAX = 3000;
const ANNOUNCEMENT_BYTES = 15_000;

/**
 * The longest announcement shown whole. They are pinned above everything
 * else, so a longer one shows its first lines until someone opens it. A
 * push cuts one short at the same length (MOST_BODY in
 * consumer/lib/push/names.ts).
 */
export const ANNOUNCEMENT_WHOLE = 600;

/** How many of each announcer's latest are read. */
export const PER_ANNOUNCER = 20;

const graphemes = (text: string) =>
	[...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(text)].length;

/** Whether an announcement is long enough to be folded until someone opens it. */
export const folds = (text: string) => graphemes(text) > ANNOUNCEMENT_WHOLE;

/**
 * The announcements in a `com.atproto.repo.listRecords` answer from `did`'s
 * server, still showing at `now`. A record is left out if it does not fit
 * the lexicon, is not in `did`'s repo (a server answering for someone
 * else), has run out, or has a link the site would not make pressable. A
 * date later than now is read as now, so nobody can pin one to the top.
 */
export function readAnnouncements(did: string, answer: unknown, now: number): Announcement[] {
	const records = (answer as { records?: unknown } | null)?.records;
	if (!Array.isArray(records)) return [];
	const prefix = `at://${did}/${ANNOUNCEMENT}/`;
	const out: Announcement[] = [];
	for (const raw of records) {
		const { uri, value } = (raw ?? {}) as { uri?: unknown; value?: unknown };
		if (typeof uri !== 'string' || !uri.startsWith(prefix)) continue;
		const rkey = uri.slice(prefix.length);
		if (!/^[a-zA-Z0-9._~:-]{1,512}$/.test(rkey)) continue;
		const parsed = lex.$safeParse(value);
		if (!parsed.success) continue;
		const { text, link, until, createdAt } = parsed.value;
		const at = Date.parse(createdAt);
		if (!Number.isFinite(at)) continue;
		const ends = until === undefined ? null : Date.parse(until);
		if (ends !== null && !(ends > now)) continue;
		const clean = text.trim();
		if (!clean) continue;
		out.push({
			uri,
			did,
			rkey,
			text: clean,
			link: link ? safeUrl(link) : null,
			until: ends,
			at: Math.min(at, now)
		});
	}
	return out.sort((a, b) => b.at - a.at);
}

/** Announcements as notifications, newest first. `who` names their authors. */
export function announcementNotes(
	list: readonly Announcement[],
	who: (did: string) => Who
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
			personal: true
		}));
}

/** Why an announcement can't be posted as written, in words for the announcer, or null when it can. */
export function announcementProblem(text: string, link: string, until: number | null, now: number) {
	const clean = cleanText(text, 10_000);
	if (!clean) return 'Write something to announce.';
	if (graphemes(clean) > ANNOUNCEMENT_MAX) {
		return `That’s ${graphemes(clean)} characters. An announcement can have ${ANNOUNCEMENT_MAX}.`;
	}
	// The bytes run out first only with a lot of emoji.
	if (new TextEncoder().encode(clean).length > ANNOUNCEMENT_BYTES)
		return 'That’s too long to announce.';
	if (link.trim() && !safeUrl(link)) {
		return 'The link has to be a web address (https://…) or a path on this site (/polls).';
	}
	if (until !== null && !(until > now)) return 'Pick an end that is still to come.';
	return null;
}

/**
 * The record for a new announcement, with its key, or null when it can't be
 * posted as written (announcementProblem says why).
 */
export function makeAnnouncement(
	text: string,
	link: string,
	until: number | null,
	now = Date.now()
): { rkey: string; record: lex.Main } | null {
	if (announcementProblem(text, link, until, now)) return null;
	const url = link.trim() ? safeUrl(link) : null;
	const record: lex.Main = {
		$type: ANNOUNCEMENT,
		text: cleanText(text, 10_000),
		...(url ? { link: url } : {}),
		...(until !== null ? { until: new Date(until).toISOString() as lex.Main['until'] } : {}),
		createdAt: new Date(now).toISOString() as lex.Main['createdAt']
	};
	return lex.$safeParse(record).success ? { rkey: tid(now), record } : null;
}
