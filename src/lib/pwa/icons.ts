/**
 * The site's icons for a phone's home screen, an installed app and a
 * notification, drawn from the mark in src/lib/assets/favicon.svg.
 *
 * The favicon is the drawing that already holds up at small sizes (its ties
 * and cuts are heavier than the page's mark), so each icon is that drawing
 * set on a square of paper, in the default palette's light colours. Phones
 * cut icons to their own shapes, so each kind leaves the room its platform
 * asks for:
 *
 * - `any`: the mark large on its paper, for browsers that show the icon as it is.
 * - `maskable`: the mark inside the middle 80% circle, which Android keeps
 *   whatever shape it cuts (https://w3c.github.io/manifest/#icon-masks).
 * - `apple`: a full square, since iOS rounds the corners itself and fills
 *   anything transparent with black.
 * - `badge`: the mark's outline alone, white on nothing, for the small icon
 *   Android shows in the status bar beside a notification. Android draws it
 *   in one colour, from its transparency only.
 *
 * Pure, so the drawings can be tested; src/routes/icons turns them into
 * pictures when the site is built.
 */

import favicon from '#lib/assets/favicon.svg?raw';

/** The paper and the ink, as the default palette has them in light (src/palettes.css). */
export const PAPER = '#f9f5ee';
export const INK = '#1f1400';

export type IconKind = 'any' | 'maskable' | 'apple' | 'badge';

export type Icon = {
	/** The file's name under /icons/. */
	file: string;
	size: number;
	kind: IconKind;
};

export const ICONS: readonly Icon[] = [
	{ file: 'icon-192.png', size: 192, kind: 'any' },
	{ file: 'icon-512.png', size: 512, kind: 'any' },
	{ file: 'maskable-192.png', size: 192, kind: 'maskable' },
	{ file: 'maskable-512.png', size: 512, kind: 'maskable' },
	{ file: 'apple-touch-icon.png', size: 180, kind: 'apple' },
	{ file: 'badge-96.png', size: 96, kind: 'badge' }
];

export const iconNamed = (file: string): Icon | undefined => ICONS.find((i) => i.file === file);

/** How much of the square the mark takes, by kind. */
const SHARE: Record<IconKind, number> = {
	any: 0.78,
	// The mark is round enough that a square of 64% sits inside the 80% circle.
	maskable: 0.64,
	apple: 0.74,
	badge: 0.92
};

/** The favicon's drawing: everything inside its <svg>, without its comment or its dark colours. */
function markDrawing(): { viewBox: string; inner: string } {
	const open = favicon.match(/<svg[^>]*viewBox="([^"]+)"[^>]*>/);
	if (!open || open.index === undefined) throw new Error('favicon.svg has no viewBox');
	const inner = favicon
		.slice(open.index + open[0].length, favicon.lastIndexOf('</svg>'))
		.replace(/<!--[\s\S]*?-->/g, '')
		// An icon is drawn once, light: it cannot follow the system's dark the way a tab's icon can.
		.replace(/@media[^{]*\{[^{}]*(\{[^{}]*\}[^{}]*)*\}/g, '');
	return { viewBox: open[1], inner };
}

/** Every fill and stroke of the mark in one colour, for the badge. */
const inOneColour = (inner: string, colour: string) =>
	inner.replace(
		/<style>[\s\S]*?<\/style>/,
		`<style>.a,.b,.c{fill:${colour}}.tie{stroke:${colour}}</style>`
	);

/** An icon's drawing, as SVG, `size` pixels square. */
export function drawIcon(icon: Icon): string {
	const { viewBox, inner } = markDrawing();
	const side = 100 * SHARE[icon.kind];
	const at = (100 - side) / 2;
	const paper = icon.kind === 'badge' ? '' : `<rect width="100" height="100" fill="${PAPER}"/>`;
	const mark = icon.kind === 'badge' ? inOneColour(inner, '#ffffff') : inner;
	return (
		`<svg xmlns="http://www.w3.org/2000/svg" width="${icon.size}" height="${icon.size}" viewBox="0 0 100 100">` +
		paper +
		`<svg x="${at}" y="${at}" width="${side}" height="${side}" viewBox="${viewBox}">${mark}</svg>` +
		`</svg>`
	);
}
