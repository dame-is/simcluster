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
 * A browser that cannot draw a view transition, or a person who has asked
 * for less motion, gets the pages changing in one frame, as before. The
 * first half of this file is pure, so it can be tested without a browser.
 */

import { tick } from 'svelte';
import type { onNavigate } from '$app/navigation';
import { arrangementFor } from '#lib/floor/geometry.ts';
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
export function heading(
	from: Room,
	to: Room,
	arrangement: 'wide' | 'tall'
): { x: number; y: number } {
	const a = from[arrangement];
	const b = to[arrangement];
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
	if (!travels() || !navigation.from || !navigation.to || navigation.willUnload) return;
	const move = moveBetween(navigation.from.url, navigation.to.url);
	if (!move) return;

	const root = document.documentElement;
	const mine = ++trip;
	let kind: Travel = move.kind;
	/** The tile's name while it carries the heading's name, to give it back its own. */
	let named: HTMLElement | null = null;

	for (const length of LENGTHS) root.style.removeProperty(length);
	if (move.kind === 'enter') {
		named = aim(tileOf(move.room));
		if (!document.querySelector('.tile')) kind = 'step';
	} else if (move.kind === 'across') {
		const way = heading(move.from, move.to, arrangementFor(window.innerWidth, window.innerHeight));
		root.style.setProperty('--travel-x', `${Math.round(way.x * FAR)}px`);
		root.style.setProperty('--travel-y', `${Math.round(way.y * FAR)}px`);
	} else if (move.kind === 'deeper' || move.kind === 'shallower') {
		root.style.setProperty('--travel-x', `${move.kind === 'deeper' ? FAR : -FAR}px`);
	}
	under = kind;
	root.dataset.travel = kind;

	const done = () => {
		if (named) named.style.viewTransitionName = '';
		if (mine !== trip) return;
		under = null;
		delete root.dataset.travel;
		for (const length of LENGTHS) root.style.removeProperty(length);
	};

	return new Promise((resolve) => {
		const transition = document.startViewTransition(async () => {
			resolve();
			await navigation.complete.catch(() => {});
			await tick();
			if (mine !== trip) return;
			if (move.kind === 'leave') {
				// The floor is the page now: the old page closes onto the tile it was reached by.
				named = aim(tileOf(move.room));
				if (!named && !document.querySelector('.tile')) root.dataset.travel = under = 'step';
			}
		});
		// A move that is cut short (by the next one, say) is no failure.
		transition.ready.catch(() => {});
		transition.updateCallbackDone.catch(() => {});
		transition.finished.catch(() => {}).then(done);
	});
}
