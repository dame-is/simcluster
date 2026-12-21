/**
 * Going from one page to another, as a move and not a cut.
 *
 * Each navigation is one of a few kinds of move, told apart by where the two
 * pages are (src/lib/place.ts): into a room from the floor, back out to it,
 * from one room to another, in and out of something a room holds. The kind
 * is written on <html> as `data-travel`, and the browser draws the page that
 * is left and the page that is reached as two pictures (a view transition),
 * which the rules in src/motion.css move according to the kind.
 *
 * Two kinds need to know where things are on the screen. Going into a room,
 * the page opens out of the room's tile on the floor, and going back it
 * closes onto it: the tile's place in the window is measured and handed to
 * the stylesheet as four lengths. Going from room to room, the pages move
 * the way the two rooms lie on the floor.
 *
 * A link in the chat or the forum to somewhere else on the site (a spot,
 * src/lib/talk/spots.ts) goes with the move: the link that was pressed is
 * drawn travelling to what it names, to the line or the reply the address
 * points at, or else to the page's heading, as a tile's name goes up to be
 * a room's. A page that lands on something waits for the move to be over
 * (`moved`) before it lights it (src/lib/talk/landing.svelte.ts).
 *
 * A browser that cannot draw a view transition, or a person who has asked
 * for less motion, gets the pages changing in one frame, as before. The
 * first half of this file is pure, so it can be tested without a browser.
 */

import { tick } from 'svelte';
import type { onNavigate } from '$app/navigation';
import { placeFor, type Place } from '#lib/place.ts';
import type { Room } from '#lib/rooms.ts';
import { still } from './motion.ts';

export type Travel = 'enter' | 'leave' | 'across' | 'deeper' | 'shallower' | 'step';

export type Move =
	| { kind: 'enter' | 'leave'; room: Room }
	| { kind: 'across'; from: Room; to: Room }
	| { kind: 'deeper' | 'shallower' | 'step' };

/** How many levels down a place is: the floor is 0, a room or a page 1, what a room opens 2 or more. */
export function depthOf(place: Place): number {
	if (!place.up) return 0;
	if (place.up.href === '/') return 1;
	return place.sub && place.up.href === place.sub.path ? 3 : 2;
}

/**
 * What kind of move it is from one address to another, or null when it is
 * not a move at all: the same page with something about it changed (a
 * filter, the next piece along), which changes in place.
 */
export function moveBetween(from: URL, to: URL, now = Date.now()): Move | null {
	const a = placeFor(from.pathname, from.search, now);
	const b = placeFor(to.pathname, to.search, now);
	const down = depthOf(b) - depthOf(a);
	if (!a.up && b.room) return { kind: 'enter', room: b.room };
	if (!b.up && a.room) return { kind: 'leave', room: a.room };
	if (a.room && b.room && a.room.id !== b.room.id) {
		return { kind: 'across', from: a.room, to: b.room };
	}
	if (a.room && b.room && down) return { kind: down > 0 ? 'deeper' : 'shallower' };
	return from.pathname === to.pathname ? null : { kind: 'step' };
}

/** Which way one room lies from another on the floor, as a step one long: right and down are positive. */
export function heading(from: Room, to: Room): { x: number; y: number } {
	const a = from.cells;
	const b = to.cells;
	const dx = b.x + b.w / 2 - (a.x + a.w / 2);
	const dy = b.y + b.h / 2 - (a.y + a.h / 2);
	const far = Math.hypot(dx, dy) || 1;
	return { x: dx / far, y: dy / far };
}

/* ── In the browser ── */

/** A navigation, as the router describes one to `onNavigate`. */
type Navigation = Parameters<Parameters<typeof onNavigate>[0]>[0];

/** How far off its place a page starts when it comes in from one side, in pixels. */
const FAR = 26;

const LENGTHS = ['top', 'right', 'bottom', 'left', 'x', 'y'].map((name) => `--travel-${name}`);

/** The kind of move under way, or null between moves. */
let under: Travel | null = null;
/** Which move that is, so that one that ends late does not tidy up after a newer one. */
let trip = 0;

/** The kind of move that is bringing the page in, for a page that sets itself down differently after one. */
export const travelling = (): Travel | null => under;

/** Settles when the move under way is over, or at once between moves. */
let over: Promise<void> = Promise.resolve();

/** Once the move under way, if there is one, is over: for whatever a page does once it is set down. */
export const moved = (): Promise<void> => over;

/** The link to a spot that was just pressed, and where it goes, until the move it starts takes it. */
let carried: { link: HTMLElement; to: URL } | null = null;

/**
 * The link to a spot that is being followed: it goes with the move it
 * starts. Called as it is pressed, before the navigation.
 */
export function carry(link: HTMLElement, to: string) {
	carried = { link, to: new URL(to, location.href) };
}

/** A hash as an element's id: without its # and percent-decoded where it can be. */
function idOfHash(hash: string): string {
	try {
		return decodeURIComponent(hash.slice(1));
	} catch {
		return hash.slice(1);
	}
}

/**
 * Where a page reached by a link to a spot sets it down: the element the
 * address's hash names (or the part of it marked `data-land`, where only
 * part of it is the thing itself, as a reply is its card and not the
 * replies under it), or else the page's heading. Returns it and whether it
 * was found by the hash, or null when there is nowhere.
 */
function landingOf(url: URL): { node: HTMLElement; byHash: boolean } | null {
	const at = url.hash.length > 1 ? document.getElementById(idOfHash(url.hash)) : null;
	if (at)
		return { node: at.querySelector<HTMLElement>(':scope > [data-land]') ?? at, byHash: true };
	const heading = document.querySelector<HTMLElement>('.room .bar h1');
	return heading ? { node: heading, byHash: false } : null;
}

/** Whether something is drawn and at least partly in the window. */
function inView(node: HTMLElement): boolean {
	const box = node.getBoundingClientRect();
	if (box.width < 2 || box.height < 2) return false;
	return box.bottom > 0 && box.right > 0 && box.top < window.innerHeight && box.left < innerWidth;
}

/** Whether pages change by a move here: the browser can draw one, and less motion has not been asked for. */
export const travels = (): boolean =>
	typeof document !== 'undefined' && 'startViewTransition' in document && !still();

/** A room's tile on the floor, if the floor is the page. */
const tileOf = (room: Room) => document.querySelector<HTMLElement>(`.tile[data-room="${room.id}"]`);

/**
 * Tell the stylesheet where a tile is in the window, as how far it is in
 * from each edge, and give its name the name the page's heading has, so the
 * browser carries the one to the other. Returns the tile's name, or null
 * when the tile is not in view: then nothing is said, and the page opens
 * from the middle of the window.
 */
function aim(tile: HTMLElement | null): HTMLElement | null {
	const box = tile?.getBoundingClientRect();
	const width = document.documentElement.clientWidth;
	const height = window.innerHeight;
	if (!tile || !box || box.width < 8 || box.height < 8) return null;
	if (box.right <= 0 || box.left >= width || box.bottom <= 0 || box.top >= height) return null;
	const root = document.documentElement.style;
	root.setProperty('--travel-top', `${Math.max(0, box.top)}px`);
	root.setProperty('--travel-right', `${Math.max(0, width - box.right)}px`);
	root.setProperty('--travel-bottom', `${Math.max(0, height - box.bottom)}px`);
	root.setProperty('--travel-left', `${Math.max(0, box.left)}px`);
	const name = tile.querySelector<HTMLElement>('.name');
	if (name) name.style.viewTransitionName = 'travel-name';
	return name;
}

/**
 * Show a navigation as a move. Called for every navigation, from the
 * layout's `onNavigate`; what it returns holds the navigation back for the
 * moment the browser takes to draw the page being left.
 */
export function travel(navigation: Navigation): void | Promise<void> {
	// The link to a spot that was pressed, if this is where it goes.
	const pressed = carried;
	carried = null;
	if (!travels() || !navigation.from || !navigation.to || navigation.willUnload) return;
	const from = navigation.from.url;
	const to = navigation.to.url;
	const link =
		pressed && pressed.to.href === to.href && pressed.link.isConnected ? pressed.link : null;
	const move = moveBetween(from, to);
	// From one thing in a room to another (one thread to the next) is a change in place, unless a
	// link to it was pressed: then that link goes there, over a page that fades into the next.
	// Within the page, to a line or a reply, the page moves to it instead (landing.svelte.ts).
	const within = from.pathname === to.pathname && from.search === to.search;
	if (!move && (!link || within)) return;

	const root = document.documentElement;
	const mine = ++trip;
	let kind: Travel = move?.kind ?? 'step';
	/** The tile's name while it carries the heading's name, to give it back its own. */
	let named: HTMLElement | null = null;
	/** What the pressed link is drawn travelling to, once the page is there. */
	let landed: HTMLElement | null = null;

	for (const length of LENGTHS) root.style.removeProperty(length);
	if (move?.kind === 'enter') {
		named = aim(tileOf(move.room));
		if (!document.querySelector('.tile')) kind = 'step';
	} else if (move?.kind === 'across') {
		const way = heading(move.from, move.to);
		root.style.setProperty('--travel-x', `${Math.round(way.x * FAR)}px`);
		root.style.setProperty('--travel-y', `${Math.round(way.y * FAR)}px`);
	} else if (move?.kind === 'deeper' || move?.kind === 'shallower') {
		root.style.setProperty('--travel-x', `${move.kind === 'deeper' ? FAR : -FAR}px`);
	}
	// The pressed link is drawn as it is now, to go to where it lands. Back to the floor, the
	// page closes onto its tile instead.
	const goes = !!link && move?.kind !== 'enter' && move?.kind !== 'leave';
	if (link && goes) link.style.viewTransitionName = 'travel-spot';
	under = kind;
	root.dataset.travel = kind;

	const done = () => {
		if (named) named.style.viewTransitionName = '';
		if (landed) landed.style.viewTransitionName = '';
		if (mine !== trip) return;
		under = null;
		delete root.dataset.travel;
		for (const length of LENGTHS) root.style.removeProperty(length);
	};

	return new Promise((resolve) => {
		const transition = document.startViewTransition(async () => {
			resolve();
			// The link has been drawn: if it is still on the page reached, it is not what it lands on.
			if (link) link.style.viewTransitionName = '';
			await navigation.complete.catch(() => {});
			await tick();
			if (mine !== trip) return;
			if (move?.kind === 'leave') {
				// The floor is the page now: the old page closes onto the tile it was reached by.
				named = aim(tileOf(move.room));
				if (!named && !document.querySelector('.tile')) root.dataset.travel = under = 'step';
			}
			// Whatever the address points at is put in the middle of its window, where the page
			// will light it, so the link goes to where it will stay. Without a link going there
			// (Back, say), the page is left where it was put.
			const landing = goes ? landingOf(to) : null;
			if (landing?.byHash) landing.node.scrollIntoView({ block: 'center', behavior: 'instant' });
			if (landing && inView(landing.node)) {
				landed = landing.node;
				landed.style.viewTransitionName = 'travel-spot';
			}
		});
		// A move that is cut short (by the next one, say) is no failure.
		transition.ready.catch(() => {});
		transition.updateCallbackDone.catch(() => {});
		over = transition.finished.catch(() => {}).then(done);
	});
}
