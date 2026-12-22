/**
 * When to suggest putting the site on the home screen, and when to leave
 * it be. It is not suggested to someone on their first look round: from
 * their third visit, a little way in, or once they have stayed a while on
 * any visit. Put away with "Not now", it rests for a fortnight; put away
 * twice, it is not suggested again. Read the steps, or put it on the home
 * screen, and that is the end of it. Notifications, under Settings, keeps the
 * steps for anyone who wants them after that.
 *
 * What is remembered of this is kept in the browser, in the shape `Kept`,
 * and src/lib/install/install.svelte.ts reads and writes it. These are the
 * rules alone, worked on plain values, so the tests can hold them to it.
 */

export type Kept = {
	/** How many visits there have been in this browser. */
	visits: number;
	/** When the site was last open and in view here, in milliseconds. */
	seen: number;
	/** How many times the suggestion has been put away with "Not now". */
	declined: number;
	/** Not to be suggested before this time, in milliseconds: 0 for any time. */
	rest: number;
	/** Whether it is done with: put on the home screen, or the steps read. */
	done: boolean;
	/** Whether it is known to have been put on the home screen, which the tour ticks off (src/lib/tour). */
	added: boolean;
};

export const FRESH: Kept = { visits: 0, seen: 0, declined: 0, rest: 0, done: false, added: false };

/** Away this long, and coming back is another visit: half an hour, as most counts of visits have it. */
export const AWAY = 30 * 60_000;

/** From this visit on, it is suggested... */
export const VISITS = 3;

/** ...once the site has been in view this long in the visit, so it never meets someone at the door. */
export const SETTLE = 20_000;

/** On any visit, the first included, it is suggested once the site has been in view this long. */
export const STAY = 4 * 60_000;

/** Put away, it waits this long before it is suggested again: a fortnight. */
export const REST = 14 * 24 * 60 * 60_000;

/** Put away this many times, it is not suggested again. */
export const DECLINES = 2;

const count = (value: unknown) =>
	typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0;

/** What was kept, read back: anything missing or not understood is taken as never having happened. */
export function readKept(raw: unknown): Kept {
	if (!raw || typeof raw !== 'object') return FRESH;
	const kept = raw as Record<string, unknown>;
	return {
		visits: Math.floor(count(kept.visits)),
		seen: count(kept.seen),
		declined: Math.floor(count(kept.declined)),
		rest: count(kept.rest),
		done: kept.done === true,
		added: kept.added === true
	};
}

/**
 * The site is in view at `now`: another visit if it has been away long
 * enough since it was last seen, the same one otherwise.
 */
export function look(kept: Kept, now: number): { kept: Kept; arrived: boolean } {
	const arrived = now - kept.seen >= AWAY;
	return {
		kept: { ...kept, visits: arrived ? kept.visits + 1 : kept.visits, seen: now },
		arrived
	};
}

/** Whether to suggest it at `now`, the site having been in view for `inView` milliseconds of this visit. */
export function due(kept: Kept, now: number, inView: number): boolean {
	if (kept.done || kept.declined >= DECLINES || now < kept.rest) return false;
	return inView >= STAY || (kept.visits >= VISITS && inView >= SETTLE);
}

/** Put away with "Not now" at `now`. */
export function decline(kept: Kept, now: number): Kept {
	return { ...kept, declined: kept.declined + 1, rest: now + REST };
}

/** Done with: the steps read. */
export function finish(kept: Kept): Kept {
	return { ...kept, done: true };
}

/** On the home screen, and so done with too. */
export function add(kept: Kept): Kept {
	return { ...kept, done: true, added: true };
}
