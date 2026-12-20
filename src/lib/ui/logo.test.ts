import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PALETTES } from '#lib/theme.svelte.ts';
import { HOME, LINKS, OUTWARD } from './mark.ts';

/*
 * The mark is drawn three times: src/lib/ui/Logo.svelte for the page,
 * src/lib/assets/favicon.svg for a browser tab, and the splash in
 * src/app.html for the moment before the site's code has arrived. These keep
 * the three the same drawing, keep the page's copy on the palette, and keep
 * the colours the other two carry the default palette's, as
 * src/palettes.css has them.
 */

// Read from the project's root, where the tests run.
const logo = readFileSync('src/lib/ui/Logo.svelte', 'utf8');
const favicon = readFileSync('src/lib/assets/favicon.svg', 'utf8');
const css = readFileSync('src/palettes.css', 'utf8');
const shell = readFileSync('src/app.html', 'utf8');

/** Every path in a drawing, in the order it is drawn. */
const paths = (source: string) => [...source.matchAll(/\sd="([^"]+)"/g)].map(([, d]) => d);

/** Where a drawing puts its accounts. */
const accounts = (source: string) =>
	[...source.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)"/g)].map(([, x, y]) => `${x},${y}`);

/** What one block of src/palettes.css sets. */
function tokens(selector: string): Record<string, string> {
	const body = css.split(`${selector} {`)[1]?.split('}')[0];
	if (!body) throw new Error(`No block for ${selector} in src/palettes.css`);
	return Object.fromEntries(
		[...body.matchAll(/([\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()])
	);
}

describe('the mark', () => {
	it('is nine accounts in three outlines', () => {
		expect(accounts(logo)).toHaveLength(9);
		expect(new Set(accounts(logo)).size).toBe(9);
		expect(paths(logo).filter((d) => d.endsWith('Z'))).toHaveLength(3);
	});

	it('takes every colour from the palette', () => {
		const drawing = logo.slice(logo.indexOf('<svg'), logo.indexOf('</svg>'));
		const colours = [...drawing.matchAll(/\s(?:fill|stroke)="([^"]+)"/g)].map(([, value]) => value);

		// White and black are the mask's: what to keep of the outlines and what to cut out.
		const allowed = /^(none|white|black|currentColor|var\(--data-[123]\))$/;
		expect(colours.filter((value) => !allowed.test(value))).toEqual([]);
		expect(colours.filter((value) => value.startsWith('var('))).toEqual([
			'var(--data-1)',
			'var(--data-2)',
			'var(--data-3)'
		]);
	});
});

describe('the favicon', () => {
	it('is the same drawing as the mark', () => {
		const shared = paths(logo).filter((d) => paths(favicon).includes(d));

		// The strokes between the outlines, then the three outlines.
		expect(paths(favicon)).toHaveLength(4);
		expect(shared).toEqual(paths(favicon));
		expect(accounts(favicon)).toEqual(accounts(logo));
	});

	it('wears the default palette, light and dark', () => {
		const palette = `[data-palette='${PALETTES[0].id}']`;
		const [light, dark] = (favicon.match(/<style>([\s\S]*?)<\/style>/)?.[1] ?? '').split('@media');
		const worn = (rules: string) =>
			Object.fromEntries(
				[...rules.matchAll(/\.(\w+)\{(?:fill|stroke):(#[0-9a-f]{6})\}/g)].map(
					([, name, colour]) => [name, colour]
				)
			);
		const expected = (set: Record<string, string>) => ({
			a: set['--data-1'],
			b: set['--data-2'],
			c: set['--data-3'],
			tie: set['--text-primary']
		});

		expect(worn(light)).toEqual(expected(tokens(palette)));
		expect(dark).toContain('prefers-color-scheme:dark');
		expect(worn(dark)).toEqual(expected(tokens(`${palette}[data-theme='dark']`)));
	});
});

describe('the splash', () => {
	const drawing = shell.slice(shell.indexOf('<div id="splash"'), shell.indexOf('</svg>'));
	const styles = shell.slice(shell.indexOf('<style>'), shell.indexOf('</style>'));
	const tenth = (n: number) => String(Math.round(n * 10) / 10);
	const line = (ax: number, ay: number, bx: number, by: number) =>
		`M${tenth(ax)} ${tenth(ay)}L${tenth(bx)} ${tenth(by)}`;

	it('is the same drawing as the mark', () => {
		const hulls = paths(logo).filter((d) => d.endsWith('Z'));

		expect(accounts(drawing)).toEqual(accounts(logo));
		expect(paths(drawing).filter((d) => d.endsWith('Z'))).toEqual(hulls);
	});

	it('cuts the follows inside a community out of its outline', () => {
		const inside = LINKS.filter(([u, v]) => HOME[u][2] === HOME[v][2]);
		const cuts = inside.map(([u, v]) => line(HOME[u][0], HOME[u][1], HOME[v][0], HOME[v][1]));

		expect(paths(drawing)[0]).toBe(cuts.join(''));
	});

	// An outline covers its end of a tie, so the tie starts just outside the
	// account: near enough that an outline stepping out never leaves it behind.
	it('ties the communities together, from just outside each account', () => {
		const clear = 6.2;
		const across = LINKS.filter(([u, v]) => HOME[u][2] !== HOME[v][2]);
		const ties = across.map(([u, v]) => {
			const [ax, ay] = HOME[u];
			const [bx, by] = HOME[v];
			const d = Math.hypot(bx - ax, by - ay);
			const [ux, uy] = [(bx - ax) / d, (by - ay) / d];
			return line(ax + ux * clear, ay + uy * clear, bx - ux * clear, by - uy * clear);
		});

		expect(paths(drawing)[1]).toBe(ties.join(''));
	});

	it('steps each community out the way the mark does', () => {
		const step = 3.4;
		const turns = [...drawing.matchAll(/--dx: (-?[\d.]+)px; --dy: (-?[\d.]+)px; --turn: (\d)/g)];

		expect(turns.map(([, x, y, turn]) => [x, y, turn])).toEqual(
			OUTWARD.map(([x, y], k) => [tenth(x * step), tenth(y * step), String(k)])
		);
	});

	it('wears the default palette, light and dark, until the stylesheet is in', () => {
		const palette = `[data-palette='${PALETTES[0].id}']`;
		// What a block falls back to, by the token it would rather have.
		const worn = (selector: string) => {
			const body = styles.split(`${selector} {`)[1]?.split('}')[0] ?? '';
			return Object.fromEntries(
				[...body.matchAll(/var\((--[\w-]+), (#[0-9a-f]{6})\)/g)].map(([, name, colour]) => [
					name,
					colour
				])
			);
		};
		const expected = (set: Record<string, string>) => ({
			'--data-1': set['--data-1'],
			'--data-2': set['--data-2'],
			'--data-3': set['--data-3'],
			'--text-primary': set['--text-primary'],
			'--bg-primary': set['--bg-primary']
		});

		expect(worn('#splash')).toEqual(expected(tokens(palette)));
		expect(worn("[data-theme='dark'] #splash")).toEqual(
			expected(tokens(`${palette}[data-theme='dark']`))
		);
	});
});
