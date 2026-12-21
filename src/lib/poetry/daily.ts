/**
 * The day's post in Post Poetry: one post a day, the same for everyone, cut
 * into tiles that every member gets to remix (./words.ts, kitFromDay).
 *
 * The posts are Top Chicken's winners: the posts that got the most likes in
 * the cluster on the day they were crowned (src/lib/landmarks/topChicken.ts).
 * scripts/gather-daily-posts.ts reads them and writes the schedule,
 * ./daily.json, keeping only those with MIN_WORDS words or more that can go
 * on a tile, from accounts that let signed-out visitors see them, and with
 * no adult or graphic label. The schedule keeps each post's address, never
 * its text: the room reads the post itself on the day.
 *
 * Days are counted as the icebreakers count them, by the visitor's own
 * clock (src/lib/data/prompts.ts), so everyone has the same post on the same
 * date. The first date of the schedule has its first post, and so on; past
 * the end it goes round again. Posts are only ever added at the end, so a
 * day's post stays the day's post once it has come up.
 *
 * A post that cannot be read on its day (deleted since, or labelled since)
 * gives way to the next one in the schedule, for everyone alike.
 *
 * Imports nothing but types, so the schedule script can use it as it is.
 */

/** The first date of the schedule, as YYYY-MM-DD. */
export const DAILY_START = '2026-12-21';

/** How many words that can go on a tile a post needs to be a day's post. */
export const MIN_WORDS = 15;

/** One post in the schedule. */
export type DailyPost = {
	/** The post, as an at-uri. */
	uri: string;
	/** The date it was crowned Top Chicken, as YYYY-MM-DD. */
	crowned: string;
	/** How many of its words can go on a tile, when it was gathered. */
	words: number;
};

/** The schedule, as ./daily.json keeps it. */
export type DailyFile = {
	start: string;
	minWords: number;
	/** When it was last gathered, as an ISO date. */
	gathered: string;
	posts: DailyPost[];
};

/**
 * Labels that keep a post out of the schedule, on the post or its author:
 * adult and graphic content, and the moderation labels that hide or warn.
 * `!no-unauthenticated` is checked on its own, as the author's wish.
 */
const UNFIT = new Set([
	'porn',
	'sexual',
	'nudity',
	'graphic-media',
	'gore',
	'!hide',
	'!warn',
	'!takedown',
	'!suspend'
]);

export const isUnfitLabel = (val: string) => UNFIT.has(val);

const DAY_MS = 86_400_000;

/** A date as YYYY-MM-DD, from a whole number of days since 1 January 1970. */
export const dayName = (day: number) => new Date(day * DAY_MS).toISOString().slice(0, 10);

/** A YYYY-MM-DD date as a whole number of days since 1 January 1970, or NaN. */
export const dayNumber = (name: string) => Math.floor(Date.parse(`${name}T00:00:00Z`) / DAY_MS);

const mod = (a: number, n: number) => ((a % n) + n) % n;

/**
 * The schedule's posts for a date (days since 1970, as dayOf gives it), in
 * the order they are tried: the day's own, then the ones after it, round to
 * the one before it. Empty when the schedule is.
 */
export function postsFor(day: number, file: Pick<DailyFile, 'start' | 'posts'>): DailyPost[] {
	const { posts } = file;
	if (!posts.length) return [];
	const first = mod(day - dayNumber(file.start), posts.length);
	return [...posts.slice(first), ...posts.slice(0, first)];
}
