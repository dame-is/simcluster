/**
 * How an album sits in the list of albums (src/routes/photos/+page.svelte):
 * as a small pile of prints, its cover on top and up to two of its next
 * photos under it, each whole and at its own shape, turned a little as
 * prints left on a table are. Pure, so it can be tested; the page draws
 * the prints.
 *
 * How far each print is turned comes from the album's id, so an album's
 * pile looks the same each time it is drawn and the piles in a list don't
 * all lean alike. The cover is turned least.
 */

import { shapeOf } from './rows.ts';

/** The shape of the box a pile sits in: a little wider than tall. */
export const PILE = 5 / 4;

/** The most prints in a pile: the cover and two under it. */
export const PRINTS = 3;

export type Print = {
	/** Which of the album's photos it is, by its place in the album; null for a blank print, in an album with none. */
	photo: number | null;
	/** 0 for the cover, on top; more for each print further under. */
	depth: number;
	/** How far it is turned, in degrees; less than 0 is anticlockwise. */
	tilt: number;
	/** How far it is pushed across and down from the middle, as shares of its own width and height; the cover isn't. */
	shift: [number, number];
	/** How wide it is, as a share of the box's width, so that the whole photo fits in the box at its own shape. */
	width: number;
	/** Its shape, width over height. */
	shape: number;
};

/** A number from 0 to 1 for `id` and `salt`, the same each time (FNV-1a). */
function wobble(id: string, salt: number): number {
	let hash = 0x811c9dc5 ^ salt;
	for (let i = 0; i < id.length; i++) {
		hash ^= id.charCodeAt(i);
		hash = Math.imul(hash, 0x01000193);
	}
	return (hash >>> 0) / 0xffffffff;
}

/** How wide a print of this shape can be in the box, as a share of its width. Prints under the cover are kept a little smaller, so their turned corners stay in the box. */
export const widthIn = (shape: number, depth = 0) => Math.min(1, shape / PILE) * (depth ? 0.94 : 1);

/**
 * The prints for an album with `id`, whose photos have these shapes (each
 * width over height), the cover first. An album with no photos has one
 * blank print, at the shape of most photos, 4 by 3.
 */
export function pileFor(id: string, shapes: number[]): Print[] {
	const lean = wobble(id, 0) < 0.5 ? -1 : 1;
	if (!shapes.length) {
		return [{ photo: null, depth: 0, tilt: 0, shift: [0, 0], width: widthIn(4 / 3), shape: 4 / 3 }];
	}
	return shapes.slice(0, PRINTS).map((ratio, depth) => {
		const shape = shapeOf(ratio);
		if (!depth) {
			// The cover turns under a degree, and sits in the middle.
			const tilt = round((wobble(id, 9) - 0.5) * 1.6);
			return { photo: 0, depth, tilt, shift: [0, 0], width: widthIn(shape), shape };
		}
		// The prints under it lean opposite ways, 2 to 5.5 degrees, and are pushed the way they lean, so their edges show.
		const side = depth % 2 ? lean : -lean;
		const tilt = round(side * (2 + 3.5 * wobble(id, depth)));
		const across = round(side * (0.02 + 0.03 * wobble(id, depth + 20)));
		const down = round((depth % 2 ? -1 : 1) * (0.01 + 0.02 * wobble(id, depth + 40)));
		return {
			photo: depth,
			depth,
			tilt,
			shift: [across, down],
			width: widthIn(shape, depth),
			shape
		};
	});
}

const round = (n: number) => Math.round(n * 1000) / 1000;
