/*
 * The palette recipe: how a palette's few choices (the tint of its paper,
 * and up to four inks, each a hue, a strength and how far it stands from the
 * paper) become every colour token the site uses, in light and in dark.
 *
 * It is plain JavaScript with no imports, so that the same code runs in two
 * places: in scripts/build-palettes.mjs, which writes src/palettes.css from
 * the site's own palettes, and in the browser, where a palette a member makes
 * for themselves is worked out the same way (src/lib/palettes/custom.ts).
 */

/**
 * @typedef {[number, number, number]} RGB
 * @typedef {'light' | 'dark'} Shade
 * @typedef {{ h: number, c: number, light: number, dark: number }} Ink
 * @typedef {{
 *   id: string,
 *   name: string,
 *   ground: { h: number, c: number },
 *   inks: Ink[],
 *   rooms: number[],
 *   accent: number,
 *   danger: number,
 *   live: number,
 *   more?: boolean
 * }} Palette
 */

/** The rooms, in the order src/lib/rooms.ts lists them. */
export const ROOMS = [
	'chat',
	'feed',
	'listening',
	'forum',
	'map',
	'lab',
	'arcade',
	'icebreakers',
	'polls',
	'directory',
	'whiteboard',
	'rainshare',
	'forge',
	'landmarks'
];

/* ─── Colour: OKLCH to what a screen shows, and how two colours contrast ─── */

/** @param {number} v */
const toLinear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
/** @param {number} v */
const toGamma = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);

/**
 * @param {number} L
 * @param {number} C
 * @param {number} H
 * @returns {RGB}
 */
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

/** @param {RGB} rgb */
const shows = (rgb) => rgb.every((v) => v >= -0.0001 && v <= 1.0001);

/**
 * The colour at this lightness and hue, with as much of the chroma asked for as a screen can show.
 *
 * @param {number} L
 * @param {number} C
 * @param {number} H
 * @returns {RGB}
 */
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
	return /** @type {RGB} */ (
		rgb.map((v) => Math.round(toGamma(Math.min(1, Math.max(0, v))) * 255))
	);
}

/** @param {RGB} rgb */
export const hex = (rgb) => '#' + rgb.map((v) => v.toString(16).padStart(2, '0')).join('');
/**
 * @param {RGB} rgb
 * @param {number} alpha
 */
const rgba = (rgb, alpha) => `rgba(${rgb.join(', ')}, ${alpha})`;

/** @param {RGB} rgb */
export const luminance = ([r, g, b]) =>
	0.2126 * toLinear(r / 255) + 0.7152 * toLinear(g / 255) + 0.0722 * toLinear(b / 255);

/**
 * The WCAG contrast ratio of two colours, 1 to 21.
 *
 * @param {RGB} a
 * @param {RGB} b
 */
export function contrast(a, b) {
	const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
	return (hi + 0.05) / (lo + 0.05);
}

/**
 * The colour of this hue and chroma that stands at `ratio` against `paper`:
 * the lightest one that does on light paper, the darkest on dark. Where the
 * ratio cannot be reached it ends at black or white.
 *
 * @param {RGB} paper
 * @param {number} ratio
 * @param {number} C
 * @param {number} H
 * @param {boolean} dark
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

/** @type {RGB} */
const WHITE = [255, 255, 255];
/** @type {RGB} */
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

/**
 * Every token of one palette in one shade, as [name, value] pairs in the order they are written.
 *
 * @param {Palette} palette
 * @param {Shade} shade
 * @returns {[string, string][]}
 */
export function tokens(palette, shade) {
	const dark = shade === 'dark';
	const tone = (palette.more ? MORE : TONES)[shade];
	const { h: gh, c: gc } = palette.ground;
	/** @param {number[]} lc */
	const ground = ([L, C]) => oklch(L, C * gc, gh);

	const paper = ground(tone.paper.primary);
	const text = ground(tone.text.primary);
	const elevated = ground(tone.elevated);
	// What is written on an ink: white or the darkest paper (black in high
	// contrast), whichever reads better.
	const night = palette.more ? BLACK : oklch(0.165, 0.012 * gc, gh);
	/** @param {RGB} ink */
	const on = (ink) => (contrast(WHITE, ink) >= contrast(night, ink) ? WHITE : night);

	const inks = palette.inks.map((ink) => standing(paper, ink[shade], ink.c, ink.h, dark));
	const accent = palette.inks[palette.accent];
	const danger = palette.inks[palette.danger];
	// Text in a colour has to read on every paper, so it is set a little stronger than the ink itself.
	const accentText = standing(paper, tone.accent, accent.c, accent.h, dark);
	const dangerText = standing(paper, tone.accent, danger.c, danger.h, dark);
	const live = inks[palette.live];

	/** @type {[string, string][]} */
	const out = [];
	/**
	 * @param {string} name
	 * @param {string | RGB} value
	 */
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

/**
 * One block of a stylesheet: the selector, and every token as a declaration.
 *
 * @param {string} selector
 * @param {[string, string][]} pairs
 */
export const block = (selector, pairs) =>
	`${selector} {\n${pairs.map(([name, value]) => `\t${name}: ${value};`).join('\n')}\n}\n`;
