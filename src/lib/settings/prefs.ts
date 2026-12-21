/**
 * What a person can choose on the site, as it is kept in their account: the
 * one record in their settings space (net.simcluster.preferences, key
 * `self`). Every choice is optional. One that is missing has not been made,
 * and the site's default applies, so a record written by an older copy of
 * the site still reads, and one written by a newer copy keeps what this copy
 * does not know about when it is written again.
 *
 * Pure, so it can be tested without a browser.
 */

import { PREFERENCES } from '#lib/atproto/config.ts';
import { isAwayAfter, isAwayWay, type AwayAfter, type AwayWay } from '#lib/away/choice.ts';
import { isChoice } from '#lib/clients/clients.ts';
import { statusOf, statusRecord, type StatusRecord } from '#lib/data/status.ts';
import { roomNewsOf, type RoomNews } from '#lib/news/watch.ts';
import { laterLooks, looksOf, type Looks } from '#lib/news/news.ts';
import { PALETTES, THEMES, type PaletteId, type ThemeChoice } from '#lib/theme.svelte.ts';
import { joinTours, tourOf, type TourRecord } from '#lib/tour/steps.ts';

/** Whether other members see which room this person is in. */
export type Presence = 'shown' | 'hidden';

/**
 * Whether what people this person mutes on Bluesky write in the rooms, and
 * their discs, are hidden from them (src/lib/blocks). Not chosen: hidden.
 */
export type Mutes = 'hide' | 'show';

export type Prefs = {
	presence?: Presence;
	/**
	 * With `presence` hidden, when it stops being hidden, as an ISO date.
	 * Missing: hidden until they choose otherwise. In a change, null takes
	 * it away.
	 */
	presenceUntil?: string | null;
	/**
	 * The status this person shows with where they are (src/lib/data/status.ts),
	 * as the record holds it. One whose time is up is still here until it is
	 * replaced: it just reads as none. In a change, null takes it away.
	 */
	status?: StatusRecord | null;
	theme?: ThemeChoice;
	palette?: PaletteId;
	/**
	 * The app Bluesky links open in, or `ask` to be asked each time
	 * (src/lib/clients). In a change, null takes the choice away, so the
	 * person's Aturi declaration decides again, or the site asks.
	 */
	blueskyClient?: string | null;
	/**
	 * How far the person has read their notifications (src/lib/notifications),
	 * as an ISO date. It only moves forward: of two, the later wins, wherever
	 * each came from, so a device that read less never sends it back.
	 */
	notificationsSeen?: string;
	/**
	 * When the person last looked in each room, so every device agrees on
	 * what is new in it (src/lib/news). Like `notificationsSeen` it only
	 * moves forward: of two looks at a room, the later wins.
	 */
	roomsLooked?: Looks;
	/**
	 * Which rooms the person watches, counts only or has muted, and whether
	 * Home draws its pulls towards rooms with something new in them
	 * (src/lib/news/watch.ts). A choice like the theme: the last made wins.
	 */
	roomNews?: RoomNews;
	/**
	 * How far the person has got with the tour (src/lib/tour): the rooms
	 * gone into, the things done, and when it was put away or brought back.
	 * It only moves forward: two are put together, and nothing either had
	 * is lost.
	 */
	tour?: TourRecord;
	/** Whether people the person mutes on Bluesky are hidden from them in the rooms. */
	mutes?: Mutes;
	/**
	 * How the site offers what happened while the person was away
	 * (src/lib/away): as a card, as a notification, or not at all.
	 */
	awaySummary?: AwayWay;
	/** After how long away it is offered: 8 hours or a day. */
	awayAfter?: AwayAfter;
};

export const PREF_KEYS = [
	'presence',
	'presenceUntil',
	'status',
	'theme',
	'palette',
	'blueskyClient',
	'notificationsSeen',
	'roomsLooked',
	'roomNews',
	'tour',
	'mutes',
	'awaySummary',
	'awayAfter'
] as const;
export type PrefKey = (typeof PREF_KEYS)[number];

const isPresence = (v: unknown): v is Presence => v === 'shown' || v === 'hidden';
const isMutes = (v: unknown): v is Mutes => v === 'hide' || v === 'show';
const isTheme = (v: unknown): v is ThemeChoice => THEMES.some((t) => t.id === v);
const isPalette = (v: unknown): v is PaletteId => PALETTES.some((p) => p.id === v);
const isDate = (v: unknown): v is string =>
	typeof v === 'string' && v.length <= 64 && Number.isFinite(Date.parse(v));

/** The later of two dates as the record holds them, either of which may be missing. */
export function later(a: string | undefined, b: string | undefined): string | undefined {
	if (a === undefined) return b;
	if (b === undefined) return a;
	return Date.parse(b) > Date.parse(a) ? b : a;
}

/**
 * The choices a record holds that this copy of the site understands.
 * Anything else, a value it does not know or a field from a later version,
 * reads as not chosen. The record is the person's own, but it is still
 * checked: another app with access to the space could have written it.
 */
export function prefsOf(value: unknown): Prefs {
	if (!value || typeof value !== 'object') return {};
	const v = value as Record<string, unknown>;
	const out: Prefs = {};
	if (isPresence(v.presence)) out.presence = v.presence;
	if (isDate(v.presenceUntil)) out.presenceUntil = v.presenceUntil;
	const status = statusOf(v.status);
	if (status) out.status = statusRecord(status);
	if (isTheme(v.theme)) out.theme = v.theme;
	if (isPalette(v.palette)) out.palette = v.palette;
	if (isChoice(v.blueskyClient)) out.blueskyClient = v.blueskyClient;
	if (isDate(v.notificationsSeen)) out.notificationsSeen = v.notificationsSeen;
	const looks = looksOf(v.roomsLooked);
	if (looks) out.roomsLooked = looks;
	const roomNews = roomNewsOf(v.roomNews);
	if (roomNews) out.roomNews = roomNews;
	const tour = tourOf(v.tour);
	if (tour) out.tour = tour;
	if (isMutes(v.mutes)) out.mutes = v.mutes;
	if (isAwayWay(v.awaySummary)) out.awaySummary = v.awaySummary;
	if (isAwayAfter(v.awayAfter)) out.awayAfter = v.awayAfter;
	return out;
}

/**
 * `over` laid on `under`: whatever `over` has chosen wins, except how far
 * notifications have been read and when each room was looked at, where the
 * later wins, and the tour, where the two are put together.
 */
export function merge(under: Prefs, over: Prefs): Prefs {
	const out: Prefs = { ...under };
	for (const key of PREF_KEYS) {
		if (over[key] !== undefined) Object.assign(out, { [key]: over[key] });
	}
	const seen = later(under.notificationsSeen, over.notificationsSeen);
	if (seen !== undefined) out.notificationsSeen = seen;
	const looks = laterLooks(under.roomsLooked, over.roomsLooked);
	if (looks !== undefined) out.roomsLooked = looks;
	const tour = joinTours(under.tour, over.tour);
	if (tour !== undefined) out.tour = tour;
	return out;
}

/**
 * Whether someone is hidden at `now`: they chose Hidden, and the time they
 * chose it for, if they chose one, has not run out.
 */
export function hiddenAt(
	presence: Presence | undefined,
	until: number | null | undefined,
	now: number
): boolean {
	return presence === 'hidden' && (until == null || now < until);
}

export const isEmpty = (prefs: Prefs) => PREF_KEYS.every((key) => prefs[key] === undefined);

/**
 * The record to write: the one already there, with these choices put over
 * it and the time it was changed. A choice set to null is taken out. Fields
 * this copy does not know are kept, so writing from here never takes away a
 * choice made in a newer copy.
 */
export function recordOf(
	current: Record<string, unknown> | null,
	patch: Prefs,
	now = Date.now()
): Record<string, unknown> & { $type: typeof PREFERENCES; updatedAt: string } {
	const kept: Record<string, unknown> = {};
	for (const [key, value] of Object.entries(current ?? {})) {
		if (key !== '$type' && key !== 'updatedAt' && value !== undefined) kept[key] = value;
	}
	for (const key of PREF_KEYS) {
		if (patch[key] === null) delete kept[key];
		else if (patch[key] !== undefined) kept[key] = patch[key];
	}
	// Read on another device since this one read: what is there may be later than what is sent.
	const seen = later(
		isDate(current?.notificationsSeen) ? current.notificationsSeen : undefined,
		patch.notificationsSeen
	);
	if (seen !== undefined) kept.notificationsSeen = seen;
	// The same for each room's look. Sent nothing about rooms, what is there is left as it is.
	if (patch.roomsLooked) {
		kept.roomsLooked = laterLooks(looksOf(current?.roomsLooked, now), patch.roomsLooked);
	}
	// And the tour: what is there is put together with what is sent, so another device's progress stays.
	if (patch.tour) kept.tour = joinTours(tourOf(current?.tour, now), patch.tour);
	return { ...kept, $type: PREFERENCES, updatedAt: new Date(now).toISOString() };
}
