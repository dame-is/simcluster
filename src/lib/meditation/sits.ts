/**
 * Sitting together in the meditation room.
 *
 * A sit is a stretch of time that some members sit through at once: it
 * begins at a moment on the clock and lasts so many minutes. Whoever
 * begins one says so in their presence record (`sit` in
 * net.simcluster.presence), and whoever joins says the same start and
 * length in theirs. There is no record of the sit apart from that: the
 * people who give the same start and length are in the same sit, and when
 * the last of them stops saying it, it is gone. Nothing is kept of a sit
 * once it is over.
 *
 * It rides in presence rather than in a collection of its own because the
 * sign-in names every collection the site writes: a new one would ask
 * every member to sign in again (docs/atproto.md).
 *
 * A sit begins a little after it is begun, on a whole minute, so that
 * whoever else is around has time to see it and come in, and so that it
 * can be said as a time ("begins at 9:43"). Every browser rings the bell
 * at the same moment by its own clock, which is close enough.
 *
 * Pure, so it can be tested without a browser.
 */

export type Sit = {
	/** When it begins, in milliseconds. */
	start: number;
	/** How long it lasts. */
	minutes: number;
};

/** The lengths offered, in minutes. */
export const LENGTHS = [5, 10, 15, 20, 30, 45] as const;

/** The length a sit is begun at, unless another is picked. */
export const LENGTH = 10;

/** The longest sit the lexicon allows, in minutes. */
export const MAX_MINUTES = 120;

/** The least time between beginning a sit and its first bell, for others to come in. */
export const LEAD = 45_000;

/**
 * The longest a presence record may say a sit is off for, ahead of when it
 * was written. The site never says more than LEAD and a minute; this is
 * for another app, or a clock that is out, and it stops a record from
 * keeping someone sitting for long after they wrote it.
 */
export const MAX_LEAD = 10 * 60_000;

/** How long after a sit is over someone in it still counts as sitting, while their tab catches up. */
export const AFTER = 30_000;

const MINUTE = 60_000;

/** When a sit is over. */
export const sitEnd = (sit: Sit) => sit.start + sit.minutes * MINUTE;

/** When a sit begun at `now` begins: the first whole minute at least LEAD away. */
export const startFor = (now: number) => Math.ceil((now + LEAD) / MINUTE) * MINUTE;

/** Whether two are the same sit: the same start and the same length. */
export const sameSit = (a: Sit | null | undefined, b: Sit | null | undefined) =>
	a === b || (!!a && !!b && a.start === b.start && a.minutes === b.minutes);

/** A sit as one string, to tell sits apart by. */
export const sitKey = (sit: Sit) => `${sit.start}/${sit.minutes}`;

/** Whether a length is one a sit can have. */
export const fitsLength = (minutes: number) =>
	Number.isInteger(minutes) && minutes >= 1 && minutes <= MAX_MINUTES;

/**
 * A sit as a presence record gives it (`startsAt`, `minutes`), written at
 * `at`, or null when it is not one: a time that does not read, a length
 * the lexicon does not allow, or a start further ahead of the writing than
 * MAX_LEAD.
 */
export function sitOf(
	raw: { startsAt: string; minutes: number } | null | undefined,
	at: number
): Sit | null {
	if (!raw) return null;
	const start = Date.parse(raw.startsAt);
	if (!Number.isFinite(start) || !fitsLength(raw.minutes)) return null;
	if (start - at > MAX_LEAD) return null;
	return { start, minutes: raw.minutes };
}

/**
 * Where a sit is at `now`: `gathering` until it begins, `sitting` while it
 * lasts, `over` after.
 */
export type Phase = 'gathering' | 'sitting' | 'over';

export function phaseOf(sit: Sit, now: number): Phase {
	if (now < sit.start) return 'gathering';
	return now < sitEnd(sit) ? 'sitting' : 'over';
}

/**
 * Whether a presence record that says this sit still counts at `now`, even
 * if its member's tab has stopped saying where they are: until a little
 * after the sit is over. A phone put down with its screen off goes quiet,
 * and its member is still sitting.
 */
export const holds = (sit: Sit, now: number) => now < sitEnd(sit) + AFTER;

/** A sit with the people in it, and where it is at. */
export type Circle<P> = { sit: Sit; key: string; people: P[]; phase: Phase };

/**
 * The sits that are not over yet, each with the people who say it: the one
 * that began or begins first leads, and of two at once the one with more
 * people in it.
 */
export function sitsOf<P extends { sit: Sit | null }>(
	people: readonly P[],
	now: number
): Circle<P>[] {
	const by = new Map<string, Circle<P>>();
	for (const person of people) {
		const sit = person.sit;
		if (!sit) continue;
		const phase = phaseOf(sit, now);
		if (phase === 'over') continue;
		const key = sitKey(sit);
		const circle = by.get(key);
		if (circle) circle.people.push(person);
		else by.set(key, { sit, key, people: [person], phase });
	}
	return [...by.values()].sort(
		(a, b) => a.sit.start - b.sit.start || b.people.length - a.people.length
	);
}

/**
 * The breath the room keeps, in and out, the same for everyone because it
 * goes by the clock: in for four seconds, out for six. A longer breath out
 * than in is the usual advice for settling.
 */
export const BREATH = { in: 4_000, out: 6_000 } as const;
export const BREATH_MS = BREATH.in + BREATH.out;

/**
 * Where the room's breath is at `now`: in or out, how far through that
 * (0 to 1), and how long until it turns.
 */
export function breathAt(now: number): { way: 'in' | 'out'; through: number; turns: number } {
	const at = ((now % BREATH_MS) + BREATH_MS) % BREATH_MS;
	return at < BREATH.in
		? { way: 'in', through: at / BREATH.in, turns: BREATH.in - at }
		: { way: 'out', through: (at - BREATH.in) / BREATH.out, turns: BREATH_MS - at };
}

/** A stretch of time on a clock face: "4:05", "0:09", "45:00". Never below nothing. */
export function clockText(ms: number): string {
	const total = Math.max(0, Math.ceil(ms / 1000));
	const m = Math.floor(total / 60);
	const s = total % 60;
	return `${m}:${String(s).padStart(2, '0')}`;
}

/** How long, in words: "1 minute", "10 minutes". */
export const lengthText = (minutes: number) => `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;

/** How long, before the word it describes: "a 10-minute sit". */
export const lengthWord = (minutes: number) => `${minutes}-minute`;

const TIME = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });

/** A moment as the time of day, the way this browser writes one: "9:43 AM", "09:43". */
export const timeText = (at: number) => TIME.format(at);

/** How long is left, in words, to the minute it is in: "6 minutes left", "less than a minute left". */
export function leftText(ms: number): string {
	if (ms < MINUTE) return 'less than a minute left';
	return `${lengthText(Math.ceil(ms / MINUTE))} left`;
}
