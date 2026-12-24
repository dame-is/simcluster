/**
 * The design system's rule for anything made as tall as the window: it takes
 * `--window-h` and never `100dvh` itself (`--window-h` in src/app.css has
 * why). Only the most a thing may be, its `max-height`, can still say
 * `100dvh`, since that shapes no page. Pure, so it can be tested;
 * src/lib/window.test.ts runs it over src/.
 */

export type Bare = {
	/** The line `100dvh` is written on, counted from 1. */
	line: number;
	/** The property that takes it, as written. */
	property: string;
};

/** The token, which is the one place `100dvh` is written for a height. */
const TOKEN = '--window-h';

const blank = (part: string) => part.replace(/[^\n]/g, ' ');

/**
 * The CSS in a stylesheet, or in a component's style blocks, with everything
 * else and the comments blanked out, so that a line is still where it was.
 * Which of the two the text is has to be said: a stylesheet's comments can
 * name a `<style>`, as src/app.css's do. src/lib/ui/root.ts reads the CSS
 * through it as well.
 */
export function cssOf(text: string, component: boolean): string {
	let css = text;
	if (component) {
		css = '';
		let at = 0;
		for (const block of text.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)) {
			const start = block.index + block[0].indexOf('>') + 1;
			css += blank(text.slice(at, start)) + block[1];
			at = start + block[1].length;
		}
		css += blank(text.slice(at));
	}
	return css.replace(/\/\*[\s\S]*?\*\//g, blank);
}

/** A property and what it is given, up to the end of the declaration. A selector's `a:hover` reads as one too, and never holds a length. */
const DECLARED = /(?<![\w-])(--[\w-]+|[a-z-]+)(\s*:)([^;{}]*)/g;
const WHOLE = /(?<![\d.])100dvh\b/;

/**
 * The declarations in this stylesheet, or in this component's style blocks,
 * that size something by `100dvh` itself: every one that is not a
 * `max-height`.
 */
export function bareWindowHeights(text: string, component = false): Bare[] {
	const css = cssOf(text, component);
	const found: Bare[] = [];
	for (const match of css.matchAll(DECLARED)) {
		const [, property, colon, value] = match;
		const inValue = value.search(WHOLE);
		if (inValue < 0 || property === 'max-height' || property === TOKEN) continue;
		const at = match.index + property.length + colon.length + inValue;
		found.push({ line: css.slice(0, at).split('\n').length, property });
	}
	return found;
}
