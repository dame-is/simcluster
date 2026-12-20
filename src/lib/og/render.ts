/**
 * A share card, drawn: from a page's card (cards.ts) to a picture.
 */

import { Resvg } from '@resvg/resvg-js';
import type { Card } from './cards.ts';
import { W } from './draw.ts';
import { inks, type Shade } from './inks.ts';
import { tile } from './tile.ts';

/** Whether the site's cards are drawn in the light palette or the dark one. */
export const SHADE: Shade = 'light';

/** A shade by name, as `?shade=` gives it while the site is being worked on. Anything but "light" or "dark" is the one the site's cards wear. */
export const shadeNamed = (name: string | null): Shade =>
	name === 'light' || name === 'dark' ? name : SHADE;

/** A card's drawing, as SVG. */
export function drawCard(card: Card, shade: Shade = SHADE): string {
	return tile(card, inks(shade));
}

/** A card's picture, as a PNG. */
export function renderCard(card: Card, shade: Shade = SHADE): Uint8Array {
	const svg = drawCard(card, shade);
	return new Resvg(svg, { fitTo: { mode: 'width', value: W }, font: { loadSystemFonts: false } })
		.render()
		.asPng();
}
