/**
 * Reading announcements out of what an announcer's server answers, checked
 * against their lexicon, and building the record an announcer posts
 * (./announcements.ts says what they are). Apart from the rest, and imported
 * on demand, because the check brings the whole lexicon validator with it.
 * Pure, so it can be tested without a network.
 */

import { ANNOUNCEMENT } from '#lib/atproto/config.ts';
import { tid } from '#lib/atproto/tid.ts';
import { cleanText, safeUrl } from '#lib/data/text.ts';
import * as lex from '#lib/lexicons/net/simcluster/announcement.ts';
import { announcementProblem, type Announcement } from './announcements.ts';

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
