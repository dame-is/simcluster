/**
 * The trail: the places this tab has been, newest first, so that one press
 * goes back to the last of them and the same press again comes back.
 *
 * A place is Home, a room, a room inside a room, or one of the pages off
 * Home (src/lib/place.ts). Each place on the trail remembers the address
 * that was last open in it, how far down that page was scrolled, and what
 * the page called itself, so going back to the forum goes back to the
 * thread that was open there and not to the forum's front. Moving about
 * inside one place (from thread to thread, from game to game) moves
 * nothing on the trail: the place just remembers the newer address.
 *
 * Going back skips Home, and the room that a room inside a room is in,
 * since the way up already leads there in one press (Header.svelte,
 * RoomShell.svelte). They are gone back to only when there is nowhere
 * else, so that someone who came in from Home and goes back still goes
 * somewhere.
 *
 * Pure, so it can be tested without a browser; trail.svelte.ts keeps it.
 */

import { pageFor, placeFor } from '#lib/place.ts';
import { roomForPath, subColor, subroomForPath } from '#lib/rooms.ts';
import { SITE_NAME } from '#lib/site.ts';

export type Stop = {
	/** Which place this is: the path of its front page (`/`, `/forum`, `/landmarks/museum`, `/settings`). */
	at: string;
	/** The address last open there: its path, query and fragment. */
	href: string;
	/** How far down the page was scrolled when it was left, in pixels, when it was. */
	y?: number;
	/** What the page called itself when it was left, when that says more than the place's name: a thread's title, say. */
	title?: string;
};

/** How many places the trail keeps. */
export const KEEP = 8;

const HOME = '/';

/** The place a path is in, as the path of its front page, or null for a page that is only passed through. */
export function placeOf(pathname: string): string | null {
	if (!pathname.split('/').some(Boolean)) return HOME;
	return (
		subroomForPath(pathname)?.path ?? roomForPath(pathname)?.path ?? pageFor(pathname)?.path ?? null
	);
}

/** The path in an address. */
const pathIn = (href: string): string => new URL(href, 'http://localhost').pathname;

/** The fragments that only say what to land on: a line in the chat, a reply in the forum, an icebreaker answer. */
const LANDING = /^#(line|reply|answer)-/;

/**
 * An address as a place remembers it. A fragment that only says what to land
 * on (src/lib/talk/landing.svelte.ts) is left off: coming back, the page is
 * put back as far down as it was left, and landing again would move it to
 * the line it was first reached by and light that once more. A fragment
 * that is part of what the page shows, such as the Map's `#graph`, is kept.
 */
export function addressOf(href: string): string {
	const at = href.indexOf('#');
	return at >= 0 && LANDING.test(href.slice(at)) ? href.slice(0, at) : href;
}

/** Arrive at an address: its place comes to the front of the trail, remembering that address. */
export function arrive(trail: readonly Stop[], reached: string): Stop[] {
	const href = addressOf(reached);
	const at = placeOf(pathIn(href));
	if (!at) return [...trail];
	const was = trail.find((stop) => stop.at === at);
	// Back at the very address it was left at, it keeps how far down it was and what it was called.
	const stop = was?.href === href ? was : { at, href };
	return [stop, ...trail.filter((one) => one.at !== at)].slice(0, KEEP);
}

/** Leave an address: its place remembers it, how far down the page was, and what the page was called. */
export function leave(trail: readonly Stop[], left: string, y: number, title?: string): Stop[] {
	const href = addressOf(left);
	const at = placeOf(pathIn(href));
	return trail.map((stop) => {
		if (stop.at !== at) return stop;
		const left: Stop = { at, href };
		if (y >= 1) left.y = Math.round(y);
		if (title) left.title = title;
		return left;
	});
}

/** The places above one that the way up already reaches: Home, and for a room inside a room, the room it is in. */
export function above(at: string): string[] {
	const sub = subroomForPath(at);
	return sub ? [HOME, `/${sub.parent}`] : [HOME];
}

/**
 * The places to offer from a path, newest first, at most `most` of them:
 * everywhere this tab has been but here and the places the way up reaches.
 * The first is where going back goes.
 */
export function recentFrom(trail: readonly Stop[], pathname: string, most = 4): Stop[] {
	const here = placeOf(pathname);
	const skip = above(here ?? HOME);
	return trail.filter((stop) => stop.at !== here && !skip.includes(stop.at)).slice(0, most);
}

/**
 * Where going back from a path goes: the last place before this one that
 * the way up does not already reach, or, when there is none, the last
 * place before this one. Null when this tab has been nowhere else.
 */
export function backFrom(trail: readonly Stop[], pathname: string): Stop | null {
	const here = placeOf(pathname);
	return recentFrom(trail, pathname, 1)[0] ?? trail.find((stop) => stop.at !== here) ?? null;
}

/** What a place is called and the ink it wears, for a stop on the trail. */
export function lookOf(at: string): { name: string; color?: string } {
	const place = placeFor(at);
	return { name: place.name, color: place.sub ? subColor(place.sub) : place.room?.color };
}

/**
 * What a page called itself, from the window's title, when it says more than
 * the name of its place: "A thread's title · simcluster.net" gives the
 * thread's title, and "Forum · simcluster.net" gives nothing.
 */
export function titleIn(windowTitle: string, at: string): string | undefined {
	const end = ` · ${SITE_NAME}`;
	const title = (
		windowTitle.endsWith(end) ? windowTitle.slice(0, -end.length) : windowTitle
	).trim();
	if (!title || title === SITE_NAME || title === lookOf(at).name) return undefined;
	return title.length > 120 ? `${title.slice(0, 119)}…` : title;
}

/** A trail read back from where it was kept, with anything that is not a stop on it left out. */
export function trailFrom(kept: unknown): Stop[] {
	if (!Array.isArray(kept)) return [];
	const trail: Stop[] = [];
	for (const one of kept) {
		if (!one || typeof one !== 'object') continue;
		const { at, href, y, title } = one as Record<string, unknown>;
		// An address on this site only: a path, and not one that names another host (`//example.com`).
		if (typeof at !== 'string' || typeof href !== 'string' || !/^\/(?![/\\])/.test(href)) continue;
		if (placeOf(pathIn(href)) !== at || trail.some((stop) => stop.at === at)) continue;
		const stop: Stop = { at, href };
		if (typeof y === 'number' && Number.isFinite(y) && y >= 1) stop.y = Math.round(y);
		if (typeof title === 'string' && title) stop.title = title;
		trail.push(stop);
	}
	return trail.slice(0, KEEP);
}
