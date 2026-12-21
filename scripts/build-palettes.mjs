/*
 * Writes src/palettes.css: every colour the site uses, for each palette in
 * light and in dark.
 *
 *   npm run palettes           write the file
 *   npm run palettes -- --check   fail if the file is out of date
 *
 * A palette is a short list of choices (PALETTES below): the tint of its
 * paper, and up to four inks, each a hue and a strength. Everything else is
 * worked out from them, and worked out the same way for every palette:
 *
 *   - Colours are picked in OKLCH, where equal steps look equal, then
 *     brought inside what a screen can show by giving up chroma, never hue.
 *   - How light an ink is comes from the contrast it must have with the
 *     paper, not from a number someone liked. So an ink is as readable on a
 *     warm paper as on a cool one, in light as in dark.
 *   - What is written on an ink (a person's initials on their disc) is
 *     white or near-black, whichever reads better on that ink.
 *
 * How that is worked out is in src/lib/palettes/recipe.js, which the browser
 * runs too, for a palette a member makes for themselves. This script holds
 * the site's own palettes and writes them down.
 *
 * To change a palette, change its entry and run the script. To add one, add
 * an entry here, its id and name to PALETTES in src/lib/theme.svelte.ts and
 * its id to the list in src/app.html. src/lib/palettes.test.ts then checks
 * the new palette's contrast along with the rest.
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { block, ROOMS, tokens } from '../src/lib/palettes/recipe.js';

export { contrast, hex, luminance, oklch, ROOMS, tokens } from '../src/lib/palettes/recipe.js';

const OUT = fileURLToPath(new URL('../src/palettes.css', import.meta.url));

/**
 * The palettes. In each:
 *
 *   ground  the hue of the paper and the ink of the interface, and how much
 *           of it there is (0 is a true grey, 1 the usual faint tint)
 *   inks    up to four colours: hue, chroma, and the contrast each has with
 *           the paper in light and in dark. They colour the rooms, the map's
 *           communities and people's discs.
 *   rooms   which ink each room wears, in the order of ROOMS. Neighbours on
 *           the floor get different inks where the palette has enough. The
 *           whiteboard sits between three rooms in three inks, so it takes
 *           the fourth. Landmarks wears the fourth, quietest ink in every
 *           palette too, far from the whiteboard on the wide floor: the
 *           rooms inside it are drawn in the other three (src/lib/rooms.ts).
 *           The feed, at the other end, takes an ink that neither the chat
 *           nor the arcade beside it wears. The polls take the chat's ink:
 *           the feed, the arcade and the icebreakers round them all wear
 *           others. Rainshare, in the top right corner beside the map and
 *           over the directory, takes the first ink too, which neither of
 *           them wears; the lab shares it, across a corner. The listening
 *           room, under the feed and beside the icebreakers, takes the second
 *           ink, which neither of them wears. The Forge, under Rainshare,
 *           beside the map and over the directory, takes the ink that none
 *           of those three wears: the fourth in most palettes. Landmarks and
 *           the whiteboard wear it too, but they are across the floor.
 *   accent  the ink that links, the focus ring and the grid lines take
 *   danger, live  the inks for "this deletes something" and "this is on"
 *   more    true for the high-contrast palette: stronger edges, no tints
 */
export const PALETTES = [
	{
		id: 'riso',
		name: 'Riso',
		ground: { h: 85, c: 1.8 },
		inks: [
			{ h: 263, c: 0.2, light: 6, dark: 6.2 },
			{ h: 2, c: 0.24, light: 4.6, dark: 6.6 },
			{ h: 88, c: 0.17, light: 3.1, dark: 11 },
			{ h: 70, c: 0.025, light: 11, dark: 12.5 }
		],
		rooms: [0, 2, 1, 1, 2, 0, 1, 2, 0, 1, 3, 0, 3, 3],
		accent: 0,
		danger: 1,
		live: 0
	},
	{
		id: 'triadic',
		name: 'Triadic',
		ground: { h: 285, c: 1 },
		inks: [
			{ h: 285, c: 0.2, light: 5.8, dark: 6.2 },
			{ h: 45, c: 0.19, light: 5, dark: 6.6 },
			{ h: 165, c: 0.16, light: 4.6, dark: 7.4 },
			{ h: 285, c: 0.03, light: 10.5, dark: 12.5 }
		],
		rooms: [0, 2, 1, 1, 2, 0, 1, 2, 0, 1, 3, 0, 3, 3],
		accent: 0,
		danger: 1,
		live: 2
	},
	{
		id: 'complementary',
		name: 'Complementary',
		ground: { h: 250, c: 1 },
		inks: [
			{ h: 250, c: 0.19, light: 5, dark: 6.4 },
			{ h: 70, c: 0.17, light: 4.6, dark: 7.6 },
			{ h: 252, c: 0.11, light: 11.5, dark: 12.5 },
			{ h: 66, c: 0.12, light: 8.4, dark: 12.5 }
		],
		rooms: [0, 2, 1, 1, 2, 0, 3, 2, 0, 3, 3, 0, 1, 3],
		accent: 0,
		danger: 1,
		live: 0
	},
	{
		id: 'analogous',
		name: 'Analogous',
		ground: { h: 60, c: 1.1 },
		inks: [
			{ h: 350, c: 0.2, light: 7, dark: 5.6 },
			{ h: 40, c: 0.18, light: 5.6, dark: 7 },
			{ h: 85, c: 0.16, light: 3, dark: 13 },
			{ h: 50, c: 0.035, light: 11.5, dark: 10 }
		],
		rooms: [0, 2, 1, 1, 2, 0, 1, 2, 0, 1, 3, 0, 3, 3],
		accent: 0,
		danger: 0,
		live: 2
	},
	{
		id: 'mono',
		name: 'Monochrome',
		ground: { h: 258, c: 1.3 },
		inks: [
			{ h: 260, c: 0.21, light: 5.4, dark: 6.6 },
			{ h: 262, c: 0.12, light: 12.5, dark: 12.5 },
			{ h: 256, c: 0.15, light: 3.1, dark: 3.8 },
			{ h: 258, c: 0.06, light: 8, dark: 9.5 }
		],
		rooms: [0, 2, 1, 1, 2, 0, 1, 2, 0, 1, 3, 0, 3, 3],
		accent: 0,
		danger: 1,
		live: 0
	},
	{
		id: 'grayscale',
		name: 'Grayscale',
		ground: { h: 0, c: 0 },
		inks: [
			{ h: 0, c: 0, light: 5.4, dark: 6.6 },
			{ h: 0, c: 0, light: 14, dark: 14 },
			{ h: 0, c: 0, light: 3.1, dark: 3.8 },
			{ h: 0, c: 0, light: 8.4, dark: 9.6 }
		],
		rooms: [0, 2, 1, 1, 2, 0, 1, 2, 0, 1, 3, 0, 3, 3],
		accent: 1,
		danger: 1,
		live: 1
	},
	{
		id: 'contrast',
		name: 'High contrast',
		ground: { h: 0, c: 0 },
		inks: [
			{ h: 265, c: 0.26, light: 7, dark: 7.5 },
			{ h: 60, c: 0.2, light: 7, dark: 11 },
			{ h: 325, c: 0.24, light: 12.5, dark: 14 },
			{ h: 0, c: 0, light: 21, dark: 21 }
		],
		rooms: [0, 2, 1, 1, 2, 0, 1, 2, 0, 1, 3, 0, 3, 3],
		accent: 0,
		danger: 1,
		live: 0,
		more: true
	}
];

/* ─── The file ─── */

const HEADER = `/*
 * Every colour the site uses, for each palette in light and in dark.
 *
 * Written by scripts/build-palettes.mjs: do not edit this file. Change the
 * palette there and run \`npm run palettes\`. What each token is for is in
 * src/app.css.
 *
 * Which block applies is set on <html> before the first paint (src/app.html)
 * and kept in step by src/lib/theme.svelte.ts. The first palette is also the
 * one a page wears before either has run.
 */
`;

export function render() {
	const blocks = PALETTES.flatMap((palette, i) =>
		/** @type {const} */ (['light', 'dark']).map((shade) => {
			const own = `[data-palette='${palette.id}']`;
			const selector =
				shade === 'dark' ? `${own}[data-theme='dark']` : i === 0 ? `:root,\n${own}` : own;
			return `/* ${palette.name}, ${shade} */\n${block(selector, tokens(palette, shade))}`;
		})
	);
	return `${HEADER}\n${blocks.join('\n')}`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const css = render();
	if (process.argv.includes('--check')) {
		let current = '';
		try {
			current = readFileSync(OUT, 'utf8');
		} catch {
			// No file yet: out of date.
		}
		if (current !== css) {
			console.error('src/palettes.css is out of date. Run `npm run palettes`.');
			process.exit(1);
		}
	} else {
		writeFileSync(OUT, css);
		console.log(`Wrote src/palettes.css: ${PALETTES.length} palettes, light and dark.`);
	}
}
