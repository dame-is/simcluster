/**
 * A share card, drawn: from a page's card (cards.ts) to a picture.
 */

import { Resvg } from '@resvg/resvg-js';
import type { Card } from './cards.ts';
import { W } from './draw.ts';
import { card as idCard } from './directions/card.ts';
import { floor } from './directions/floor.ts';
import { ink } from './directions/ink.ts';
import { tile } from './directions/tile.ts';
import { inks, type Inks, type Shade } from './inks.ts';

export type Direction = 'floor' | 'ink' | 'tile' | 'card';
export type Look = { direction: Direction; shade: Shade };

const DIRECTIONS: Record<Direction, (card: Card, set: Inks, shade: Shade) => string> = {
	floor,
	ink,
	tile,
	card: idCard
};

/** The look the site's cards wear. */
export const LOOK: Look = { direction: 'floor', shade: 'light' };

/**
 * A look by name, as `?look=` gives it while the site is being worked on:
 * "ink", or "tile-dark". Anything else is the look the site wears.
 */
export function lookNamed(name: string | null): Look {
	const [direction, shade] = (name ?? '').split('-');
	if (!(direction in DIRECTIONS)) return LOOK;
	return { direction: direction as Direction, shade: shade === 'dark' ? 'dark' : 'light' };
}

/** A card's drawing, as SVG. */
export function drawCard(card: Card, look: Look = LOOK): string {
	return DIRECTIONS[look.direction](card, inks(look.shade), look.shade);
}

/** A card's picture, as a PNG. */
export function renderCard(card: Card, look: Look = LOOK): Uint8Array {
	const svg = drawCard(card, look);
	return new Resvg(svg, { fitTo: { mode: 'width', value: W }, font: { loadSystemFonts: false } })
		.render()
		.asPng();
}
