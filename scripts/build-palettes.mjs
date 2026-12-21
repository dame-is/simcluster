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
 * To change a palette, change its entry and run the script. To add one, add
 * an entry here, its id and name to PALETTES in src/lib/theme.svelte.ts and
 * its id to the list in src/app.html. src/lib/palettes.test.ts then checks
 * the new palette's contrast along with the rest.
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const OUT = fileURLToPath(new URL('../src/palettes.css', import.meta.url));

/** The rooms, in the order src/lib/rooms.ts lists them. */
export const ROOMS = [
	'chat',
	'feed',
	'listening',
	'redthat',
	'map',
	'arcade',
	'icebreakers',
	'polls',
	'directory',
	'whiteboard',
	'rainshare',
	'forge',
	'landmarks',
	'photos'
];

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
 *           the fourth, the quietest ink in most palettes. Landmarks wears
 *           the fourth in every palette too, far from the whiteboard on the
 *           wide floor: the rooms inside it are drawn in the other three
 *           (src/lib/rooms.ts).
 *           The feed, at the other end, takes an ink that neither the chat
 *           nor the arcade beside it wears. The polls take the chat's ink:
 *           the feed, the arcade and the icebreakers round them all wear
 *           others. redth.at, over the mark between the chat and Rainshare,
 *           takes the second ink, which neither of them wears. Rainshare,
 *           between redth.at and the Forge and over the Map, takes the
 *           first ink too, which none of those three wears. The listening
 *           room, under the feed and beside the icebreakers, takes the second
 *           ink, which neither of them wears. The Forge, beside Rainshare in
 *           the top right corner and over the Directory, takes the ink that
 *           neither of those wears: the fourth in most palettes. Landmarks
 *           and the whiteboard wear it too, but they are across the floor.
 *           The Photos room, between the feed and the listening room and
 *           beside the polls, takes the fourth ink too, which none of them
 *           wears.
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
		rooms: [0, 2, 1, 1, 2, 1, 2, 0, 1, 3, 0, 3, 3, 3],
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
		rooms: [0, 2, 1, 1, 2, 1, 2, 0, 1, 3, 0, 3, 3, 3],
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
		rooms: [0, 2, 1, 1, 2, 3, 2, 0, 3, 3, 0, 1, 3, 3],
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
		rooms: [0, 2, 1, 1, 2, 1, 2, 0, 1, 3, 0, 3, 3, 3],
		accent: 0,
		danger: 0,
		live: 2
	},
	{
		// The trans pride flag: light blue, pink, white, pink, on the flag's blue
		// thinned to a paper. In dark the first three stand about as light as the
		// flag's own (#5bcefa, #f5a9b8, #ffffff). On light paper those are too pale
		// to read, so the blue and the pink are deeper, and the white stripe, which
		// the cards have already, is a slate. The second pink is far enough from
		// the first, and from the slate, for people who see colour differently.
		id: 'trans',
		name: 'Trans pride',
		ground: { h: 228, c: 1 },
		inks: [
			{ h: 226.5, c: 0.12, light: 3.1, dark: 10.7 },
			{ h: 6.3, c: 0.14, light: 3.1, dark: 10.4 },
			{ h: 228, c: 0.02, light: 11, dark: 17.5 },
			{ h: 2, c: 0.17, light: 5.5, dark: 5.8 }
		],
		rooms: [0, 2, 1, 1, 2, 1, 2, 0, 1, 3, 0, 3, 3, 3],
		accent: 0,
		danger: 1,
		live: 0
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
		rooms: [0, 2, 1, 1, 2, 1, 2, 0, 1, 3, 0, 3, 3, 3],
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
		rooms: [0, 2, 1, 1, 2, 1, 2, 0, 1, 3, 0, 3, 3, 3],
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
		rooms: [0, 2, 1, 1, 2, 1, 2, 0, 1, 3, 0, 3, 3, 3],
		accent: 0,
		danger: 1,
		live: 0,
		more: true
	}
];

// The inks are given to the rooms by their place in the list, so a list a room too long or
// too short, as a palette added while a room comes or goes can have, would colour the wrong ones.
for (const { name, rooms } of PALETTES) {
	if (rooms.length !== ROOMS.length)
		throw new Error(`${name} gives ${rooms.length} rooms an ink, and there are ${ROOMS.length}.`);
}

/* ─── Colour: OKLCH to what a screen shows, and how two colours contrast ─── */

const toLinear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toGamma = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);

function oklchToLinear(L, C, H) {
	const a = C * Math.cos((H * Math.PI) / 180);
	const b = C * Math.sin((H * Math.PI) / 180);
	const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
	const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
	const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
	return [
		4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
		-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
		-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s
	];
}

const shows = (rgb) => rgb.every((v) => v >= -0.0001 && v <= 1.0001);

/** The colour at this lightness and hue, with as much of the chroma asked for as a screen can show. */
export function oklch(L, C, H) {
	let rgb = oklchToLinear(L, C, H);
	if (!shows(rgb)) {
		let lo = 0;
		let hi = C;
		for (let i = 0; i < 24; i++) {
			const mid = (lo + hi) / 2;
			if (shows(oklchToLinear(L, mid, H))) lo = mid;
			else hi = mid;
		}
		rgb = oklchToLinear(L, lo, H);
	}
	return rgb.map((v) => Math.round(toGamma(Math.min(1, Math.max(0, v))) * 255));
}

export const hex = (rgb) => '#' + rgb.map((v) => v.toString(16).padStart(2, '0')).join('');
const rgba = (rgb, alpha) => `rgba(${rgb.join(', ')}, ${alpha})`;

export const luminance = ([r, g, b]) =>
	0.2126 * toLinear(r / 255) + 0.7152 * toLinear(g / 255) + 0.0722 * toLinear(b / 255);

/** The WCAG contrast ratio of two colours, 1 to 21. */
export function contrast(a, b) {
	const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
	return (hi + 0.05) / (lo + 0.05);
}

/**
 * The colour of this hue and chroma that stands at `ratio` against `paper`:
 * the lightest one that does on light paper, the darkest on dark. Where the
 * ratio cannot be reached it ends at black or white.
 */
function standing(paper, ratio, C, H, dark) {
	let lo = 0;
	let hi = 1;
	for (let i = 0; i < 30; i++) {
		const mid = (lo + hi) / 2;
		const reads = contrast(oklch(mid, C, H), paper) >= ratio;
		const lighter = luminance(oklch(mid, C, H)) > luminance(paper);
		if (dark) {
			if (lighter && reads) hi = mid;
			else lo = mid;
		} else if (!lighter && reads) lo = mid;
		else hi = mid;
	}
	return oklch(dark ? hi : lo, C, H);
}

/* ─── The recipe: one palette, one shade, every token ─── */

const WHITE = [255, 255, 255];
const BLACK = [0, 0, 0];

/**
 * How light the paper and the interface's ink are, as [lightness, chroma]
 * pairs; the chroma is scaled by the palette's ground. `faint`, `accent`
 * and `muted` are contrast ratios against the paper instead, `tile` is how
 * much of a room's ink goes into its tile, its edge and its name, and
 * `note` how much of an ink goes into a sticky note on the whiteboard.
 * `MORE` is the high-contrast palette's: pure paper, and every text ink at
 * 7:1 or better on every paper.
 */
const TONES = {
	light: {
		paper: { primary: [0.972, 0.006], secondary: [0.944, 0.009], tertiary: [0.912, 0.012] },
		elevated: [1, 0],
		subtle: [0.957, 0.007],
		text: { primary: [0.2, 0.03], secondary: [0.37, 0.03], tertiary: [0.49, 0.026] },
		faint: 4.6,
		hover: [0.31, 0.035],
		edges: [0.12, 0.22, 0.4],
		accent: 5.8,
		muted: 3.4,
		tile: ['11%', '68%', '55%'],
		note: '30%',
		grid: [0.09, 0.2],
		shadow: '0 12px 32px'
	},
	dark: {
		paper: { primary: [0.165, 0.012], secondary: [0.2, 0.016], tertiary: [0.255, 0.022] },
		elevated: [0.208, 0.018],
		subtle: [0.183, 0.014],
		text: { primary: [0.945, 0.012], secondary: [0.82, 0.02], tertiary: [0.68, 0.025] },
		faint: 5,
		hover: [1, 0],
		edges: [0.1, 0.18, 0.36],
		accent: 7.6,
		muted: 4,
		tile: ['14%', '58%', '70%'],
		note: '26%',
		grid: [0.07, 0.15],
		shadow: '0 14px 40px'
	}
};

const MORE = {
	light: {
		paper: { primary: [1, 0], secondary: [0.94, 0], tertiary: [0.88, 0] },
		elevated: [1, 0],
		subtle: [0.97, 0],
		text: { primary: [0, 0], secondary: [0.2, 0], tertiary: [0.3, 0] },
		faint: 10.8,
		hover: [0.25, 0],
		edges: [0.55, 0.8, 1],
		accent: 10.4,
		muted: 4.6,
		tile: ['5%', '100%', '80%'],
		note: '14%',
		grid: [0.14, 0.32],
		shadow: '0 12px 32px'
	},
	dark: {
		paper: { primary: [0, 0], secondary: [0.2, 0], tertiary: [0.29, 0] },
		elevated: [0, 0],
		subtle: [0.14, 0],
		text: { primary: [1, 0], secondary: [0.9, 0], tertiary: [0.82, 0] },
		faint: 11.5,
		hover: [0.86, 0],
		edges: [0.55, 0.8, 1],
		accent: 11,
		muted: 5.5,
		tile: ['8%', '100%', '88%'],
		note: '22%',
		grid: [0.16, 0.34],
		shadow: '0 14px 40px'
	}
};

/** Every token of one palette in one shade, as [name, value] pairs in the order they are written. */
export function tokens(palette, shade) {
	const dark = shade === 'dark';
	const tone = (palette.more ? MORE : TONES)[shade];
	const { h: gh, c: gc } = palette.ground;
	const ground = ([L, C]) => oklch(L, C * gc, gh);

	const paper = ground(tone.paper.primary);
	const text = ground(tone.text.primary);
	const elevated = ground(tone.elevated);
	// What is written on an ink: white or the darkest paper (black in high
	// contrast), whichever reads better.
	const night = palette.more ? BLACK : oklch(0.165, 0.012 * gc, gh);
	const on = (ink) => (contrast(WHITE, ink) >= contrast(night, ink) ? WHITE : night);

	const inks = palette.inks.map((ink) => standing(paper, ink[shade], ink.c, ink.h, dark));
	const accent = palette.inks[palette.accent];
	const danger = palette.inks[palette.danger];
	// Text in a colour has to read on every paper, so it is set a little stronger than the ink itself.
	const accentText = standing(paper, tone.accent, accent.c, accent.h, dark);
	const dangerText = standing(paper, tone.accent, danger.c, danger.h, dark);
	const live = inks[palette.live];

	const out = [];
	const set = (name, value) => out.push([name, typeof value === 'string' ? value : hex(value)]);

	set('--bg-primary', paper);
	set('--bg-secondary', ground(tone.paper.secondary));
	set('--bg-tertiary', ground(tone.paper.tertiary));
	set('--bg-elevated', elevated);
	set('--surface-subtle', ground(tone.subtle));

	set('--text-primary', text);
	set('--text-secondary', ground(tone.text.secondary));
	set('--text-tertiary', ground(tone.text.tertiary));
	// The faintest text (a placeholder, a dot between two facts) still has to be
	// readable, on the paper and in a field: it is set by its contrast.
	set('--text-faint', standing(paper, tone.faint, 0.02 * gc, gh, dark));
	set('--text-accent', accentText);

	set('--fill-primary', text);
	set('--fill-primary-hover', ground(tone.hover));
	set('--text-on-accent', paper);

	const [subtle, medium, strong] = tone.edges;
	set('--border-subtle', rgba(text, subtle));
	set('--border-medium', rgba(text, medium));
	set('--border-strong', strong === 1 ? hex(text) : rgba(text, strong));
	set('--edge', palette.more ? '2px' : '1px');

	if (dark) {
		set('--accent-soft', rgba(accentText, palette.more ? 0.28 : 0.16));
		set('--accent-soft-fg', palette.more ? text : oklch(0.88, accent.c * 0.45, accent.h));
		set('--accent-soft-border', palette.more ? hex(accentText) : rgba(accentText, 0.42));
	} else {
		set('--accent-soft', oklch(palette.more ? 0.9 : 0.93, accent.c * 0.2, accent.h));
		set('--accent-soft-fg', palette.more ? text : accentText);
		set('--accent-soft-border', palette.more ? accentText : oklch(0.82, accent.c * 0.4, accent.h));
	}

	set('--danger', dangerText);
	set('--danger-soft', rgba(dangerText, dark ? 0.14 : 0.1));
	set('--danger-border', palette.more ? hex(dangerText) : rgba(dangerText, dark ? 0.42 : 0.32));
	set('--status-live', live);
	set('--go', live);
	set('--on-go', on(live));

	ROOMS.forEach((room, i) => set(`--room-${room}`, inks[palette.rooms[i]]));
	ROOMS.forEach((room, i) => set(`--on-room-${room}`, on(inks[palette.rooms[i]])));

	const [tile, tileEdge, name] = tone.tile;
	set('--tile-mix', tile);
	set('--tile-edge-mix', tileEdge);
	set('--tile-edge-base', 'var(--bg-primary)');
	set('--name-mix', name);
	set('--note-mix', tone.note);

	inks.forEach((ink, i) => set(`--data-${i + 1}`, ink));
	inks.forEach((ink, i) => set(`--on-data-${i + 1}`, on(ink)));
	set('--data-muted', standing(paper, tone.muted, 0.02 * gc, gh, dark));

	const line = palette.more || !gc ? text : oklch(dark ? 0.72 : 0.5, 0.2, accent.h);
	const [fine, bold] = tone.grid;
	set('--grid-line', rgba(line, fine));
	set('--grid-line-strong', rgba(line, bold));
	set('--grid-rgb', line.join(', '));
	set('--grid-alpha', String(fine));

	set('--shadow-pop', `${tone.shadow} ${rgba(dark ? BLACK : text, dark ? 0.55 : 0.16)}`);
	// What a tool that floats over the page casts: enough to lift it off whatever is under it.
	set(
		'--shadow-tool',
		`0 1px 2px ${rgba(dark ? BLACK : text, dark ? 0.5 : 0.07)}, ` +
			`0 4px 14px ${rgba(dark ? BLACK : text, dark ? 0.36 : 0.09)}`
	);
	set('color-scheme', shade);
	return out;
}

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
		['light', 'dark'].map((shade) => {
			const own = `[data-palette='${palette.id}']`;
			const selector =
				shade === 'dark' ? `${own}[data-theme='dark']` : i === 0 ? `:root,\n${own}` : own;
			const lines = tokens(palette, shade).map(([name, value]) => `\t${name}: ${value};`);
			return `/* ${palette.name}, ${shade} */\n${selector} {\n${lines.join('\n')}\n}\n`;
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
