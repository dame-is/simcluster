/**
 * The colours a share card is drawn in.
 *
 * A card is a picture, so it cannot wear the palette the way a page does: it
 * has to have its colours written into it. They are read here from
 * src/palettes.css, the file every page takes them from, so a card is the
 * site's colours and stays so when a palette is changed
 * (scripts/build-palettes.mjs). Cards wear the first palette, the one a page
 * wears before a visitor has chosen another.
 *
 * Read from the project's root, where the site is built and the tests run.
 */

import { readFileSync } from 'node:fs';

export type Shade = 'light' | 'dark';

/** What one block of src/palettes.css sets, by name without the two dashes. */
export type Inks = Record<string, string>;

const PALETTE = 'triadic';
let css: string | undefined;
const read = new Map<Shade, Inks>();

/** Every colour token, for light or for dark. */
export function inks(shade: Shade): Inks {
	const known = read.get(shade);
	if (known) return known;
	css ??= readFileSync('src/palettes.css', 'utf8');
	const selector =
		shade === 'dark'
			? `[data-palette='${PALETTE}'][data-theme='dark'] {`
			: `[data-palette='${PALETTE}'] {`;
	const body = css.split(selector)[1]?.split('}')[0];
	if (!body) throw new Error(`No ${shade} block for the ${PALETTE} palette in src/palettes.css`);
	const set: Inks = {};
	for (const [, name, value] of body.matchAll(/--([\w-]+):\s*([^;]+);/g)) set[name] = value.trim();
	// A token may stand for another: follow it, so every value here is a colour or a number.
	for (const name of Object.keys(set)) {
		const other = /^var\(--([\w-]+)\)$/.exec(set[name])?.[1];
		if (other && set[other]) set[name] = set[other];
	}
	read.set(shade, set);
	return set;
}

type RGB = [number, number, number];

/** A colour written as #rgb or #rrggbb, as three numbers. */
function rgb(color: string): RGB {
	const hex = color.trim().replace('#', '');
	const full = hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex;
	if (!/^[0-9a-f]{6}$/i.test(full)) throw new Error(`Not a plain colour: ${color}`);
	return [0, 2, 4].map((at) => parseInt(full.slice(at, at + 2), 16)) as RGB;
}

const hex = (c: RGB) =>
	'#' +
	c
		.map((v) =>
			Math.round(Math.min(255, Math.max(0, v)))
				.toString(16)
				.padStart(2, '0')
		)
		.join('');

/**
 * Two colours mixed, as `color-mix(in srgb, a share%, b)` mixes them: that
 * is how a room's tile, its edge and its name are made from its ink.
 */
export function mix(a: string, share: number, b: string): string {
	const [x, y] = [rgb(a), rgb(b)];
	const t = share / 100;
	return hex(x.map((v, i) => v * t + y[i] * (1 - t)) as RGB);
}

/** A share written as a token writes it: "11%". */
export const share = (value: string) => parseFloat(value);

/**
 * A see-through colour (the rules and the grid are written rgba()) as the
 * plain colour it comes to on a ground, so a card's drawing holds no
 * transparency a renderer could read differently.
 */
export function over(color: string, ground: string): string {
	const parts = /^rgba?\(([^)]+)\)$/.exec(color.trim())?.[1].split(',').map(Number);
	if (!parts) return color;
	const [r, g, b, alpha = 1] = parts;
	const under = rgb(ground);
	return hex([r, g, b].map((v, i) => v * alpha + under[i] * (1 - alpha)) as RGB);
}

/** A room's ink and what goes with it: the tile it makes, the tile's edge, its name, and what is written on the ink. */
export type RoomInks = { ink: string; on: string; tile: string; edge: string; name: string };

/** What a room's ink makes on the paper, mixed as src/lib/floor/RoomTile.svelte mixes it. */
export function roomInks(set: Inks, ink: string, on: string): RoomInks {
	return {
		ink,
		on,
		tile: mix(ink, share(set['tile-mix']), set['bg-elevated']),
		edge: mix(ink, share(set['tile-edge-mix']), set['tile-edge-base']),
		name: mix(ink, share(set['name-mix']), set['text-primary'])
	};
}
