/**
 * Music's two pages, in the Create room, and which of them an address asks
 * for. Its front, at /create/music, is the group's shelf laid out as a
 * gallery (./Gallery.svelte). The board (./Studio.svelte) is a level down,
 * at /create/music?board, and so is a tape that an address brings with it:
 * one in a link (?tape=…, ./link.ts) or one from the shelf (?shelf=…,
 * ./group.ts), which is put on the board.
 *
 * The keys that mean the board are Music's `inside` in SUBROOMS
 * (src/lib/rooms.ts), which is also what gives the board its way up to the
 * shelf (src/lib/place.ts), so the two can't come apart.
 *
 * Pure, so it can be tested. ./Music.svelte reads it.
 */

import { subroomById } from '#lib/rooms.ts';
import { shelfIn } from './group.ts';
import { tapeIn } from './link.ts';

const MUSIC = subroomById('music');

/** What the board's address has after Music's own, and the whole of it. */
export const BOARD_QUERY = '?board';
export const BOARD = `${MUSIC.path}${BOARD_QUERY}` as const;

/** Whether an address asks for the board, and not for the shelf at Music's front. */
export function onBoard(search: string): boolean {
	const query = new URLSearchParams(search);
	return MUSIC.inside.some((key) => query.has(key));
}

/**
 * The tape an address brings with it: one packed into a link, one on the
 * group's shelf by its id, or one that the address names and that can't be
 * read, a link cut short or typed by hand.
 */
export type Brought = { is: 'link'; text: string } | { is: 'shelf'; id: string } | { is: 'unread' };

/** What tape an address brings, if it brings one. A link's own tape comes before the shelf's. */
export function brought(search: string): Brought | null {
	const text = tapeIn(search);
	if (text) return { is: 'link', text };
	const id = shelfIn(search);
	if (id) return { is: 'shelf', id };
	const query = new URLSearchParams(search);
	return query.has('tape') || query.has('shelf') ? { is: 'unread' } : null;
}
