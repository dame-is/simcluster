/**
 * The design system's rule for the mono face (`--mono-word` in
 * src/app.css): every CSS rule that sets it says how its words are spaced.
 * Mono gives every character a box of the same width, a space or an i as
 * much as an m, so a label or a time set in it with the face's own spacing
 * falls apart into letters ("3 h ago"). Words take the mono spacing tokens;
 * code, and text that must line up by the character, keep the face's own
 * spacing and say so with `word-spacing: normal`. Pure, so it can be
 * tested; src/lib/type.test.ts runs it over src/.
 */

export type Unspaced = {
	/** The line the face is set on, counted from 1. */
	line: number;
	/** The rule's selector, as written. */
	selector: string;
};

const MONO = /font(?:-family)?\s*:[^;{}]*var\(--font-mono\s*[,)]/g;

/** The rules in this CSS (a stylesheet, or a component with a style block) that set the mono face and say nothing of word spacing. */
export function unspacedMono(text: string): Unspaced[] {
	const found: Unspaced[] = [];
	for (const match of text.matchAll(MONO)) {
		const at = match.index;
		const open = text.lastIndexOf('{', at);
		const close = text.indexOf('}', at);
		const block = text.slice(open + 1, close < 0 ? undefined : close);
		if (/(^|[;{\s])word-spacing\s*:/.test(block)) continue;
		// A component's style block starts a rule as a closing brace would.
		const before = text
			.slice(0, open)
			.replace(/\/\*[\s\S]*?\*\//g, '')
			.replace(/<style[^>]*>/g, '}');
		const start = Math.max(
			before.lastIndexOf('}'),
			before.lastIndexOf('{'),
			before.lastIndexOf(';')
		);
		found.push({
			line: text.slice(0, at).split('\n').length,
			selector: before
				.slice(start + 1)
				.trim()
				.replace(/\s+/g, ' ')
		});
	}
	return found;
}
