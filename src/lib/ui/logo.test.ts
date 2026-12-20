import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PALETTES } from '#lib/theme.svelte.ts';

/*
 * The mark is drawn twice: src/lib/ui/Logo.svelte for the page, and
 * src/lib/assets/favicon.svg for a browser tab. These keep the two the same
 * drawing, keep the page's copy on the palette, and keep the tab's copy in
 * the default palette's colours as src/palettes.css has them.
 */

// Read from the project's root, where the tests run.
const logo = readFileSync('src/lib/ui/Logo.svelte', 'utf8');
const favicon = readFileSync('src/lib/assets/favicon.svg', 'utf8');
const css = readFileSync('src/palettes.css', 'utf8');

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
