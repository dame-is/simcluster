/**
 * What the site counts of its own use: how often each room is opened, and by
 * about how many browsers, as totals with nobody's name on them
 * (docs/usage.md). This is what a visit counts as, worked out from an address
 * and from what this browser has counted already. ./counter.ts keeps that and
 * sends it, and the database adds it up (consumer/sql/013_site_usage.sql).
 *
 * So that someone who comes back five times in a day can be told from five
 * people without anything being sent that says who they are, the browser
 * remembers where it has been counted today and this month, and says only
 * whether this is the first time. Days and months are UTC, as the database's
 * are.
 *
 * Pure, so it can be tested.
 */

import type { Access } from '#lib/atproto/access.svelte.ts';
import { roomForPath, type RoomId } from '#lib/rooms.ts';

/** Where a visit is to: the site as a whole, Home, a room, or any other page. */
export type Place = 'site' | 'home' | 'elsewhere' | RoomId;
export type Who = 'member' | 'visitor';

/** One visit, as it is sent. `day` and `month`: this browser's first there in either. */
export type Visit = { place: Place; who: Who; day: boolean; month: boolean };

/** Where this browser has been counted, today and this month, each as `who place`. */
export type Counted = { day: string; today: string[]; month: string; thisMonth: string[] };

/** Where a page is, or null for the one a sign-in comes back to, which is nobody's visit. */
export function placeOf(pathname: string): Place | null {
	if (pathname.startsWith('/oauth/')) return null;
	if (pathname === '/') return 'home';
	return roomForPath(pathname)?.id ?? 'elsewhere';
}

/** Which of the two someone counts as, or null while that isn't known. */
export function whoIs(access: Access['kind']): Who | null {
	switch (access) {
		case 'member':
			return 'member';
		case 'out':
		case 'outsider':
			return 'visitor';
		case 'checking':
		case 'unknown':
			return null;
	}
}

/** What was kept, read with care: null for anything it couldn't have written. */
export function readCounted(raw: string | null): Counted | null {
	try {
		const kept = JSON.parse(raw ?? 'null') as Partial<Counted> | null;
		const strings = (v: unknown) => Array.isArray(v) && v.every((one) => typeof one === 'string');
		if (typeof kept?.day !== 'string' || typeof kept.month !== 'string') return null;
		if (!strings(kept.today) || !strings(kept.thisMonth)) return null;
		return kept as Counted;
	} catch {
		return null;
	}
}

/**
 * The visits to send for opening these places at `now`, and what to keep once
 * they are sent. Yesterday's places, and last month's, are forgotten.
 */
export function visit(
	places: readonly Place[],
	who: Who,
	kept: Counted | null,
	now: number
): { visits: Visit[]; counted: Counted } {
	const day = new Date(now).toISOString().slice(0, 10);
	const month = day.slice(0, 7);
	const today = new Set(kept?.day === day ? kept.today : []);
	const thisMonth = new Set(kept?.month === month ? kept.thisMonth : []);
	const visits = places.map((place) => {
		const key = `${who} ${place}`;
		const one = { place, who, day: !today.has(key), month: !thisMonth.has(key) };
		today.add(key);
		thisMonth.add(key);
		return one;
	});
	return { visits, counted: { day, today: [...today], month, thisMonth: [...thisMonth] } };
}
