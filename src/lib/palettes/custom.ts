/**
 * Palettes members make for themselves.
 *
 * A member's palette is the same handful of choices as one of the site's own
 * (scripts/build-palettes.mjs): the tint of the paper, four inks, which ink
 * each room wears, and which ink links, warnings and "this is on" take. It is
 * worked out by the same recipe (src/lib/palettes/recipe.js), so it sets
 * every token the site's own palettes set, and the rest of the site needs to
 * know nothing about where a palette came from.
 *
 * The recipe makes most of a palette readable by construction: how light an
 * ink is comes from the contrast it must have with the paper. Not all of it,
 * though. Tried on thousands of random palettes, every hue, every chroma and
 * every tint of paper held, but an ink's strength (how far it stands from
 * the paper) did not always:
 *
 *   - On light paper, an ink at about 3.9:1 to 4.15:1 is too dark for
 *     near-black writing on it and too light for white, so a person's
 *     initials on their disc cannot be read.
 *   - On dark paper the same gap falls at about 4.25:1 to 4.45:1, and below
 *     about 4.25:1 a room's name on its tile can be too faint, depending on
 *     the hue.
 *
 * So a member's palette is held to the same floors as the site's own
 * (`problems`, which src/lib/palettes.test.ts checks the shipped palettes
 * against with arithmetic of its own), and `steady` moves an ink that falls
 * below one a little further from the paper until it holds.
 *
 * A palette that comes from anywhere but this page (the browser's storage,
 * the person's account, a link someone shared) goes through `paletteOf`
 * first. A palette is numbers and a name, and only the numbers reach the
 * stylesheet, so nothing in one can write CSS of its own.
 *
 * Pure, so it can be tested without a browser.
 */

import {
	block,
	contrast,
	ROOMS,
	tokens,
	type Palette,
	type RGB,
	type Shade
} from '#lib/palettes/recipe.js';

export type { Palette, Shade };

/** The palette id a member's own palette is worn under, in place of one of the site's. */
export const CUSTOM = 'custom';

export const SHADES: readonly Shade[] = ['light', 'dark'];

/** How the site's own palettes hand the rooms their inks, for a palette that does not say. */
export const ROOM_INKS = [0, 2, 1, 1, 2, 0, 1, 2, 0, 1, 3, 0, 3, 3];

/**
 * The ranges a palette's numbers are kept within. An ink stands at least
 * 3:1 from the paper, which is WCAG's floor for a mark without words, and
 * at most 21:1, which is black on white. Chroma past 0.4 is beyond what any
 * screen shows, and the recipe would give it up anyway. A paper tint of 1 is
 * the faint tint most of the site's palettes use; past 8 the paper is a
 * strong pastel, and that is as far as it goes.
 */
export const LIMITS = {
	chroma: 0.4,
	tint: 8,
	strength: [3, 21],
	name: 64
} as const;

/** How far an ink is moved at a time, while it is being steadied. */
const STEP = 0.05;

/* ─── What a palette must hold to ─── */

/**
 * One way a palette falls short: what does not read, and, where moving an
 * ink would help, which of the four (0 to 3).
 */
export type Problem = { what: string; ink?: number };

/** A colour as the recipe writes it: #rrggbb, or rgba() with its alpha as a fourth number. */
function parse(value: string): number[] {
	if (value.startsWith('#')) return [1, 3, 5].map((at) => parseInt(value.slice(at, at + 2), 16));
	const parts = value
		.match(/^rgba?\(([^)]+)\)$/)?.[1]
		.split(',')
		.map(Number);
	if (!parts) throw new Error(`Not a colour: ${value}`);
	return parts;
}

/** A colour that may be see-through, as it looks laid on `under`. */
const over = (top: number[], under: RGB): RGB => {
	const alpha = top[3] ?? 1;
	return [0, 1, 2].map((i) => top[i] * alpha + under[i] * (1 - alpha)) as RGB;
};

/** CSS `color-mix(in srgb, a share, b)`. */
const mix = (a: RGB, b: RGB, share: number): RGB =>
	a.map((v, i) => v * share + b[i] * (1 - share)) as RGB;

const PAPERS = [
	'--bg-primary',
	'--bg-secondary',
	'--bg-tertiary',
	'--bg-elevated',
	'--surface-subtle'
];

/**
 * Everything in this palette, in this shade, that falls below the floors
 * the site's own palettes are held to: 4.5:1 for text (7:1 in a palette
 * with `more`), 3:1 for an ink against the paper. The same checks as
 * src/lib/palettes.test.ts, so a palette that passes here would pass there.
 */
export function problems(palette: Palette, shade: Shade): Problem[] {
	const set = Object.fromEntries(tokens(palette, shade));
	const solid = (name: string) => parse(set[name]).slice(0, 3) as RGB;
	const share = (name: string) => parseFloat(set[name]) / 100;
	const paper = solid('--bg-primary');
	const card = solid('--bg-elevated');
	const text = palette.more ? 7 : 4.5;

	const found: Problem[] = [];
	const seen = new Set<string>();
	const need = (got: number, floor: number, what: string, ink?: number) => {
		if (got >= floor) return;
		const key = `${what}/${ink}`;
		if (seen.has(key)) return;
		seen.add(key);
		found.push(ink === undefined ? { what } : { what, ink });
	};

	for (const ink of ['--text-primary', '--text-secondary', '--text-tertiary', '--text-faint'])
		for (const under of ink === '--text-faint' ? ['--bg-primary', '--bg-elevated'] : PAPERS)
			need(contrast(solid(ink), solid(under)), text, 'text on the paper');
	for (const ink of ['--text-accent', '--danger'])
		for (const under of PAPERS)
			need(contrast(solid(ink), solid(under)), text, 'coloured text on the paper');
	need(
		contrast(solid('--danger'), over(parse(set['--danger-soft']), paper)),
		4.5,
		'a warning on its own tint'
	);

	const words = solid('--text-on-accent');
	need(contrast(words, solid('--fill-primary')), text, 'words on a button');
	need(contrast(words, solid('--fill-primary-hover')), text, 'words on a button');
	for (const under of [paper, card])
		need(
			contrast(solid('--accent-soft-fg'), over(parse(set['--accent-soft']), under)),
			4.5,
			'words on a chip that is switched on'
		);

	need(contrast(solid('--on-go'), solid('--go')), 4.5, 'writing on the "go" colour', palette.live);
	need(contrast(solid('--status-live'), paper), 3, '"this is on" against the paper', palette.live);
	need(contrast(solid('--data-muted'), paper), 3, 'the grey for backgrounds in drawings');

	const tile = share('--tile-mix');
	const name = share('--name-mix');
	const note = share('--note-mix');
	palette.inks.forEach((_, i) => {
		const ink = solid(`--data-${i + 1}`);
		need(contrast(ink, paper), 3, 'an ink against the paper', i);
		need(contrast(solid(`--on-data-${i + 1}`), ink), 4.5, 'writing on an ink', i);
		// A room's name is its ink deepened, on a tile that is its ink thinned.
		const named = mix(ink, solid('--text-primary'), name);
		const tiled = mix(ink, card, tile);
		need(contrast(named, tiled), text, "a room's name on its tile", i);
		need(contrast(named, card), 4.5, "a room's name on a card", i);
		need(contrast(solid('--text-secondary'), tiled), text, "text on a room's tile", i);
		// A sticky note on the whiteboard is an ink thinned into a card.
		const sticky = mix(ink, card, note);
		need(contrast(solid('--text-primary'), sticky), text, 'writing on a sticky note', i);
		need(contrast(solid('--text-secondary'), sticky), 4.5, 'a byline on a sticky note', i);
	});
	return found;
}

/** Whether this palette reads, in light and in dark. */
export const reads = (palette: Palette) => SHADES.every((s) => problems(palette, s).length === 0);

/* ─── Steadying ─── */

/** An ink that `steady` moved, in one shade, and how far it stands from the paper now. */
export type Moved = { ink: number; shade: Shade; from: number; to: number };

const round = (n: number) => Math.round(n * 100) / 100;

/**
 * This palette, with every ink that falls below a floor moved further from
 * the paper, a little at a time, until it holds: lighter on dark paper,
 * darker on light. A member picks the hue and how strong a colour is; how
 * far it stands from the paper is the site's to adjust, and it is adjusted
 * only as far as it has to be. Gives back the palette (a copy: the one
 * handed in is left as it was), which inks moved, and whatever still falls
 * short. That is nothing for any palette `paletteOf` lets through, as far as
 * src/lib/palettes/custom.test.ts has tried, but it is said rather than
 * assumed.
 */
export function steady(palette: Palette): { palette: Palette; moved: Moved[]; left: Problem[] } {
	const out: Palette = structuredClone(palette);
	const moved = new Map<string, Moved>();
	const left: Problem[] = [];
	const [, top] = LIMITS.strength;
	for (const shade of SHADES) {
		for (;;) {
			const found = problems(out, shade);
			const inks = new Set(found.flatMap((p) => (p.ink === undefined ? [] : [p.ink])));
			const movable = [...inks].filter((i) => out.inks[i][shade] < top);
			if (!movable.length) {
				left.push(...found);
				break;
			}
			for (const i of movable) {
				const ink = out.inks[i];
				const key = `${i}/${shade}`;
				const from = moved.get(key)?.from ?? ink[shade];
				ink[shade] = round(Math.min(top, ink[shade] + STEP));
				moved.set(key, { ink: i, shade, from, to: ink[shade] });
			}
		}
	}
	return { palette: out, moved: [...moved.values()], left };
}

/* ─── A palette from somewhere else ─── */

const number = (v: unknown): number | null =>
	typeof v === 'number' && Number.isFinite(v) ? v : null;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const hue = (v: number) => round(((v % 360) + 360) % 360);
const pick = (v: unknown, fallback: number) => {
	const n = number(v);
	return n !== null && Number.isInteger(n) && n >= 0 && n <= 3 ? n : fallback;
};

/**
 * A palette from a value nobody here wrote: the browser's storage, the
 * person's account, a shared link. Numbers out of range are brought into
 * it. Anything that is not a number where one belongs, or an ink missing,
 * and there is no palette. The id is always `CUSTOM`, whatever the value
 * says, since it is written into a selector. The name is only ever shown.
 */
export function paletteOf(value: unknown): Palette | null {
	if (!value || typeof value !== 'object') return null;
	const v = value as Record<string, unknown>;
	const ground = v.ground as Record<string, unknown> | undefined;
	const gh = number(ground?.h);
	const gc = number(ground?.c);
	if (gh === null || gc === null) return null;
	if (!Array.isArray(v.inks) || v.inks.length !== 4) return null;
	const [lo, hi] = LIMITS.strength;
	const inks: Palette['inks'] = [];
	for (const ink of v.inks as unknown[]) {
		const i = (ink ?? {}) as Record<string, unknown>;
		const [h, c, light, dark] = [i.h, i.c, i.light, i.dark].map(number);
		if (h === null || c === null || light === null || dark === null) return null;
		inks.push({
			h: hue(h),
			c: Math.round(clamp(c, 0, LIMITS.chroma) * 1000) / 1000,
			light: round(clamp(light, lo, hi)),
			dark: round(clamp(dark, lo, hi))
		});
	}
	const rooms =
		Array.isArray(v.rooms) && v.rooms.length === ROOMS.length
			? v.rooms.map((r, i) => pick(r, ROOM_INKS[i]))
			: [...ROOM_INKS];
	const name = typeof v.name === 'string' ? v.name.trim().slice(0, LIMITS.name) : '';
	return {
		id: CUSTOM,
		name: name || 'My palette',
		ground: { h: hue(gh), c: round(clamp(gc, 0, LIMITS.tint)) },
		inks,
		rooms,
		accent: pick(v.accent, 0),
		danger: pick(v.danger, 1),
		live: pick(v.live, 0)
	};
}

/* ─── Wearing one ─── */

/**
 * The stylesheet for a member's palette: a block for light and one for
 * dark, set the way src/palettes.css sets the site's own. Each selector is
 * written twice. On <html> it starts with `:root`, so it outweighs the
 * first palette's block, which also applies to `:root`, wherever this sheet
 * lands among the others. On anything else (a swatch that shows the palette
 * while the page wears another) it needs only the attribute.
 */
export function customCss(palette: Palette): string {
	const own = `[data-palette='${CUSTOM}']`;
	const dark = `${own}[data-theme='dark']`;
	return [
		`/* ${CUSTOM}, light */\n` + block(`:root${own},\n${own}`, tokens(palette, 'light')),
		`/* ${CUSTOM}, dark */\n` + block(`:root${dark},\n${dark}`, tokens(palette, 'dark'))
	].join('\n');
}
