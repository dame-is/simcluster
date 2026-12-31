/**
 * The films people keep in their diaries on Cinebluster (cinebluster.com),
 * from the public records it writes to their own accounts:
 * `com.cinebluster.film`, how one person stands with a film now, and
 * `com.cinebluster.log`, one viewing or review of it. Both name the film by
 * its number at TMDB and nothing else; its title comes from titles.ts.
 *
 * Reviews are not kept here. A row says that there is one, and links to the
 * film's page on Cinebluster, where it can be read.
 *
 * Pure, so it can be tested without a browser. The state is in
 * films.svelte.ts, and docs/listening.md, "Films", goes through the rules.
 */

import { isObject } from '#lib/data/json.ts';

export const CINE_FILM = 'com.cinebluster.film';
export const CINE_LOG = 'com.cinebluster.log';
const TMDB_MOVIE = 'com.cinebluster.defs#tmdbMovie';

/** How many rows the shelf opens with. */
export const FIRST_ROWS = 8;
/** The most of those that one person may head. */
const MOST_BY_ONE = 3;

/** What someone thinks of a film now. */
type Opinion = {
	/** Half stars, 1 to 10. */
	rating: number | null;
	liked: boolean;
};

type Entry = Opinion & {
	uri: string;
	did: string;
	/** The film's number at TMDB. */
	film: number;
	/** When the record was written, in milliseconds. */
	at: number;
};

export type Status = Entry & { watched: boolean };

export type Viewing = Entry & {
	/** The day it was watched: YYYY-MM-DD, or YYYY-MM or YYYY for an old one. */
	day: string | null;
	rewatch: boolean;
	reviewed: boolean;
};

/** Someone who has seen a film. */
export type Watcher = Opinion & {
	did: string;
	day: string | null;
	rewatch: boolean;
	reviewed: boolean;
	at: number;
};

/** A film and who has seen it, the latest first. */
export type FilmRow = { film: number; watchers: Watcher[] };

/** The film's page on Cinebluster, which shows its reviews to anyone. */
export const filmLink = (film: number) => `https://cinebluster.com/film/${film}`;

/** A record's film, if it names one by a number TMDB could have given it. */
function filmOf(subject: unknown): number | null {
	if (!isObject(subject) || subject.$type !== TMDB_MOVIE) return null;
	const id = subject.tmdbId;
	return typeof id === 'number' && Number.isSafeInteger(id) && id > 0 ? id : null;
}

const ratingOf = (value: unknown): number | null =>
	typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 10 ? value : null;

/** The latest date it is anywhere: the first time zone to reach a day is 14 hours ahead of UTC. */
const latestDay = (now: number) => new Date(now + 14 * 3_600_000).toISOString().slice(0, 10);

/** A day someone says they watched a film, or null for one that isn't a date, hasn't come yet, or was before there were films. */
export function dayOf(value: unknown, now: number): string | null {
	if (typeof value !== 'string' || !/^\d{4}(-\d{2}(-\d{2})?)?$/.test(value)) return null;
	const whole = (value + '-01-01').slice(0, 10);
	const date = new Date(`${whole}T00:00:00Z`);
	// A day past the end of its month would come back as one in the next.
	if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== whole) return null;
	return value > latestDay(now) || value < '1888' ? null : value;
}

/** What both kinds of record hold, or null for one that can't be used. */
function entry(
	kind: string,
	uri: string,
	did: string,
	value: unknown,
	now: number
): (Entry & { value: Record<string, unknown> }) | null {
	if (!isObject(value) || value.$type !== kind || !uri.startsWith(`at://${did}/${kind}/`))
		return null;
	const film = filmOf(value.subject);
	const at = typeof value.createdAt === 'string' ? Date.parse(value.createdAt) : NaN;
	if (film === null || Number.isNaN(at)) return null;
	return {
		uri,
		did,
		film,
		at: Math.min(at, now),
		rating: ratingOf(value.rating),
		liked: value.liked === true,
		value
	};
}

export function readStatus(uri: string, did: string, raw: unknown, now: number): Status | null {
	const read = entry(CINE_FILM, uri, did, raw, now);
	if (!read) return null;
	const { value, ...rest } = read;
	const updated = typeof value.updatedAt === 'string' ? Date.parse(value.updatedAt) : NaN;
	return {
		...rest,
		at: Number.isNaN(updated) ? rest.at : Math.min(updated, now),
		watched: value.watched === true
	};
}

export function readViewing(uri: string, did: string, raw: unknown, now: number): Viewing | null {
	const read = entry(CINE_LOG, uri, did, raw, now);
	if (!read) return null;
	const { value, ...rest } = read;
	return {
		...rest,
		day: dayOf(value.watchedDate, now),
		rewatch: value.rewatch === true,
		reviewed: typeof value.review === 'string' && value.review.trim() !== ''
	};
}

/** Text in order, by its characters and not by anyone's language. */
const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** The later first. One with no day comes after every one that has one, and 2019 after 2019-03. */
const later = (
	a: { day: string | null; at: number },
	b: { day: string | null; at: number }
): number => byText(b.day ?? '', a.day ?? '') || b.at - a.at;

/**
 * The shelf: a row for each film someone has seen, the latest seen first.
 *
 * Someone has seen a film if its record says they have watched it, or a log
 * has a day or calls itself a rewatch. A log with neither may be a review and
 * no more, and a film only on a watchlist isn't on the shelf. Their stars and
 * whether they like it are what the film's record says now, and a log's only
 * where there is no such record. `unsure` names those whose film records
 * haven't been read to the end: without one, what they think now isn't known,
 * and the row says nothing of it.
 */
export function shelve(
	statuses: Iterable<Status>,
	viewings: Iterable<Viewing>,
	unsure: ReadonlySet<string> = new Set()
): FilmRow[] {
	type Known = { did: string; film: number; status?: Status; logs: Viewing[] };
	const known = new Map<string, Known>();
	const of = (did: string, film: number) => {
		const key = `${did} ${film}`;
		let one = known.get(key);
		if (!one) known.set(key, (one = { did, film, logs: [] }));
		return one;
	};
	for (const status of statuses) {
		const one = of(status.did, status.film);
		// Cinebluster keeps one of these for a film, but nothing holds anyone to it.
		const was = one.status;
		if (!was || status.at > was.at || (status.at === was.at && status.uri > was.uri))
			one.status = status;
	}
	for (const viewing of viewings) of(viewing.did, viewing.film).logs.push(viewing);

	const rows = new Map<number, FilmRow>();
	for (const { did, film, status, logs } of known.values()) {
		const seen = logs
			.filter((log) => log.day !== null || log.rewatch)
			.sort((a, b) => later(a, b) || byText(b.uri, a.uri));
		if (!seen.length && !status?.watched) continue;
		const last = seen[0];
		const opinion = status ?? (unsure.has(did) ? null : last);
		const row = rows.get(film) ?? { film, watchers: [] };
		row.watchers.push({
			did,
			day: last?.day ?? null,
			at: (last ?? status)?.at ?? 0,
			rewatch: last?.rewatch ?? false,
			reviewed: logs.some((log) => log.reviewed),
			rating: opinion?.rating ?? null,
			liked: opinion?.liked ?? false
		});
		rows.set(film, row);
	}
	for (const row of rows.values()) row.watchers.sort((a, b) => later(a, b) || byText(a.did, b.did));
	return arrange(
		[...rows.values()].sort((a, b) => later(a.watchers[0], b.watchers[0]) || a.film - b.film)
	);
}

/**
 * The same rows, with no more than three of the first eight headed by one
 * person, so an evening of someone filling in their diary doesn't take the
 * whole shelf. Where nobody else has enough to fill it, theirs do.
 */
function arrange(rows: FilmRow[]): FilmRow[] {
	const heads = new Map<string, number>();
	const first: FilmRow[] = [];
	const held: FilmRow[] = [];
	for (const row of rows) {
		const { did } = row.watchers[0];
		const n = heads.get(did) ?? 0;
		if (first.length < FIRST_ROWS && n < MOST_BY_ONE) {
			first.push(row);
			heads.set(did, n + 1);
		} else held.push(row);
	}
	return [...first, ...held];
}

/** Half stars as people write them: 7 is ★★★½. */
export const stars = (rating: number) => '★'.repeat(rating >> 1) + (rating % 2 ? '½' : '');

const inUtc = (options: Intl.DateTimeFormatOptions) =>
	new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC', ...options });
const MONTH = inUtc({ year: 'numeric' });
const DAY = inUtc({ day: 'numeric' });
const WHOLE_DAY = inUtc({ day: 'numeric', year: 'numeric' });

/** A day as the shelf shows it, as exact as it was given. The year is left out of a day in this one. */
export function dayName(day: string, now: number): string {
	const [year, month, date] = day.split('-');
	if (!month) return year;
	const format = !date ? MONTH : Number(year) === new Date(now).getFullYear() ? DAY : WHOLE_DAY;
	return format.format(new Date(`${year}-${month}-${date ?? '01'}T00:00:00Z`));
}
