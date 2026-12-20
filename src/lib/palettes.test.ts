import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ROOMS } from './rooms.ts';
import { PALETTES } from './theme.svelte.ts';

/*
 * The palettes, checked as they ship. This reads src/palettes.css, not the
 * script that writes it, and measures contrast with its own arithmetic, so
 * a slip in the script's cannot pass itself.
 *
 * The floors are WCAG's: 4.5:1 for text, 3:1 for a mark that carries
 * meaning without words, and 7:1 for text in the high-contrast palette.
 */

// Read from the project's root, where the tests run. (The test runner hands
// back an empty string for a stylesheet it is asked to import.)
const css = readFileSync('src/palettes.css', 'utf8');
const page = readFileSync('src/app.html', 'utf8');

type RGB = [number, number, number];
type Block = Record<string, string>;

const SHADES = ['light', 'dark'] as const;
const INKS = [1, 2, 3, 4];

/** Every block of the file, as `palette/shade`, with what it sets. */
const blocks: Record<string, Block> = {};
for (const [, selector, body] of css
	.replace(/\/\*[\s\S]*?\*\//g, '')
	.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
	const palette = selector.match(/\[data-palette='([a-z]+)'\]/)?.[1];
	if (!palette) continue;
	const shade = selector.includes("[data-theme='dark']") ? 'dark' : 'light';
	blocks[`${palette}/${shade}`] = Object.fromEntries(
		[...body.matchAll(/([\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()])
	);
}

const ids = PALETTES.map((palette) => palette.id);
const cases = ids.flatMap((id) => SHADES.map((shade) => ({ id, shade, key: `${id}/${shade}` })));

/** A colour as the file writes it: #rrggbb, or rgba() with its alpha as a fourth number. */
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

const channel = (v: number) => {
	const c = v / 255;
	return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const luminance = ([r, g, b]: RGB) =>
	0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
const contrast = (a: RGB, b: RGB) => {
	const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
	return (hi + 0.05) / (lo + 0.05);
};

/** One block's colours, by token. */
function reader(key: string) {
	const block = blocks[key];
	const solid = (name: string) => parse(block[name]).slice(0, 3) as RGB;
	const share = (name: string) => parseFloat(block[name]) / 100;
	const paper = solid('--bg-primary');
	return {
		solid,
		paper,
		/** A token that may be see-through, laid on the paper (or on `under`). */
		laid: (name: string, under: RGB = paper) => over(parse(block[name]), under),
		/** A room's tile, and its name on it, in this ink. */
		tile: (ink: RGB) => mix(ink, solid('--bg-elevated'), share('--tile-mix')),
		name: (ink: RGB) => mix(ink, solid('--text-primary'), share('--name-mix'))
	};
}

describe('the palettes file', () => {
	it('is what scripts/build-palettes.mjs writes', () => {
		expect(() =>
			execFileSync(process.execPath, ['scripts/build-palettes.mjs', '--check'], { stdio: 'pipe' })
		).not.toThrow();
	});

	it('has a light and a dark block for each palette the picker lists, and no others', () => {
		expect(Object.keys(blocks)).toEqual(cases.map((c) => c.key));
	});

	it('gives the page the first palette before anything has chosen one', () => {
		expect(css).toContain(`:root,\n[data-palette='${ids[0]}'] {`);
	});

	it('sets the same tokens in every block', () => {
		const first = Object.keys(blocks[cases[0].key]);
		expect(first.length).toBeGreaterThan(40);
		for (const { key } of cases) expect(Object.keys(blocks[key]), key).toEqual(first);
	});

	it('colours every room, and what is written on it', () => {
		const block = blocks[cases[0].key];
		for (const room of ROOMS) {
			expect(block[`--room-${room.id}`], room.id).toBeDefined();
			expect(block[`--on-room-${room.id}`], room.id).toBeDefined();
			expect(room.color).toBe(`var(--room-${room.id})`);
			expect(room.on).toBe(`var(--on-room-${room.id})`);
		}
	});
});

describe('the script that runs before the first paint', () => {
	it('knows the same palettes as the picker', () => {
		const known = page.match(/var known = \/\^\(([a-z|]+)\)\$\//)?.[1].split('|');
		expect(known).toEqual(ids);
	});
});

describe.each(cases)('$id in $shade', ({ id, key }) => {
	const c = reader(key);
	// The high-contrast palette holds its text to 7:1; the rest to 4.5:1.
	const text = id === 'contrast' ? 7 : 4.5;
	const papers = [
		'--bg-primary',
		'--bg-secondary',
		'--bg-tertiary',
		'--bg-elevated',
		'--surface-subtle'
	];

	it('has text that reads on every paper', () => {
		for (const ink of ['--text-primary', '--text-secondary', '--text-tertiary'])
			for (const paper of papers)
				expect(contrast(c.solid(ink), c.solid(paper)), `${ink} on ${paper}`).toBeGreaterThanOrEqual(
					text
				);
	});

	it('has coloured text that reads on every paper', () => {
		for (const ink of ['--text-accent', '--danger'])
			for (const paper of papers)
				expect(contrast(c.solid(ink), c.solid(paper)), `${ink} on ${paper}`).toBeGreaterThanOrEqual(
					text
				);
		expect(contrast(c.solid('--danger'), c.laid('--danger-soft'))).toBeGreaterThanOrEqual(4.5);
	});

	it('keeps its faintest text readable on the page and in a field', () => {
		for (const paper of ['--bg-primary', '--bg-elevated'])
			expect(contrast(c.solid('--text-faint'), c.solid(paper)), paper).toBeGreaterThanOrEqual(text);
	});

	it('has buttons and chips whose words read on them', () => {
		const words = c.solid('--text-on-accent');
		expect(contrast(words, c.solid('--fill-primary'))).toBeGreaterThanOrEqual(text);
		expect(contrast(words, c.solid('--fill-primary-hover'))).toBeGreaterThanOrEqual(text);
		for (const under of ['--bg-primary', '--bg-elevated'])
			expect(
				contrast(c.solid('--accent-soft-fg'), c.laid('--accent-soft', c.solid(under))),
				`a chip on ${under}`
			).toBeGreaterThanOrEqual(4.5);
		expect(contrast(c.solid('--on-go'), c.solid('--go'))).toBeGreaterThanOrEqual(4.5);
	});

	it('has inks that stand out from the paper, with writing that reads on them', () => {
		for (const n of INKS) {
			const ink = c.solid(`--data-${n}`);
			expect(contrast(ink, c.paper), `ink ${n} on the paper`).toBeGreaterThanOrEqual(3);
			expect(contrast(c.solid(`--on-data-${n}`), ink), `on ink ${n}`).toBeGreaterThanOrEqual(4.5);
		}
		expect(contrast(c.solid('--data-muted'), c.paper)).toBeGreaterThanOrEqual(3);
		expect(contrast(c.solid('--status-live'), c.paper)).toBeGreaterThanOrEqual(3);
	});

	it('has rooms that stand out from the paper, with names that read', () => {
		for (const room of ROOMS) {
			const ink = c.solid(`--room-${room.id}`);
			expect(contrast(ink, c.paper), `${room.id} on the paper`).toBeGreaterThanOrEqual(3);
			expect(
				contrast(c.solid(`--on-room-${room.id}`), ink),
				`on ${room.id}`
			).toBeGreaterThanOrEqual(4.5);
			// A room's name is its ink deepened, on a tile that is its ink thinned.
			expect(
				contrast(c.name(ink), c.tile(ink)),
				`${room.id}'s name on its tile`
			).toBeGreaterThanOrEqual(text);
			expect(
				contrast(c.name(ink), c.solid('--bg-elevated')),
				`${room.id}'s name on a card`
			).toBeGreaterThanOrEqual(4.5);
			expect(
				contrast(c.solid('--text-secondary'), c.tile(ink)),
				`text on ${room.id}'s tile`
			).toBeGreaterThanOrEqual(text);
		}
	});

	it('has sticky notes whose writing reads, in every ink', () => {
		// A note is an ink thinned into a card, with text on it (src/lib/board/Board.svelte).
		const card = c.solid('--bg-elevated');
		const share = parseFloat(blocks[key]['--note-mix']) / 100;
		for (const n of INKS) {
			const note = mix(c.solid(`--data-${n}`), card, share);
			expect(contrast(c.solid('--text-primary'), note), `text on note ${n}`).toBeGreaterThanOrEqual(
				text
			);
			expect(
				contrast(c.solid('--text-secondary'), note),
				`a byline on note ${n}`
			).toBeGreaterThanOrEqual(4.5);
		}
	});

	it('takes every room ink from its four', () => {
		const inks = INKS.map((n) => blocks[key][`--data-${n}`]);
		for (const room of ROOMS) expect(inks, room.id).toContain(blocks[key][`--room-${room.id}`]);
	});

	it('tells the browser which shade it is', () => {
		expect(blocks[key]['color-scheme']).toBe(key.split('/')[1]);
	});
});

describe('the palettes without colour', () => {
	it.each(SHADES)('has only greys in grayscale, %s', (shade) => {
		for (const [name, value] of Object.entries(blocks[`grayscale/${shade}`])) {
			if (!/^#|^rgba?\(/.test(value)) continue;
			const [r, g, b] = parse(value);
			expect(Math.max(r, g, b) - Math.min(r, g, b), name).toBeLessThanOrEqual(2);
		}
	});

	it.each(SHADES)('has pure paper and solid, heavier edges in high contrast, %s', (shade) => {
		const block = blocks[`contrast/${shade}`];
		expect(block['--bg-primary']).toBe(shade === 'light' ? '#ffffff' : '#000000');
		expect(block['--text-primary']).toBe(shade === 'light' ? '#000000' : '#ffffff');
		expect(block['--edge']).toBe('2px');
		const c = reader(`contrast/${shade}`);
		expect(contrast(c.laid('--border-medium'), c.paper)).toBeGreaterThanOrEqual(3);
		expect(contrast(c.laid('--border-strong'), c.paper)).toBeGreaterThanOrEqual(7);
	});
});
