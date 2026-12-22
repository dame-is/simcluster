import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { unspacedMono } from './type.ts';

describe('unspacedMono', () => {
	it('finds a rule that sets the mono face and says nothing of word spacing', () => {
		const css = [
			'.a {',
			'\tcolor: red;',
			'}',
			'',
			'/* A time. */',
			'.when time {',
			'\tfont-family: var(--font-mono);',
			'}'
		].join('\n');
		expect(unspacedMono(css)).toEqual([{ line: 7, selector: '.when time' }]);
	});

	it('takes the mono spacing tokens, or the face’s own spacing said on purpose', () => {
		const words = '.t { font-family: var(--font-mono); word-spacing: var(--mono-word); }';
		const code = '.code {\n\tfont-family: var(--font-mono);\n\tword-spacing: normal;\n}';
		expect(unspacedMono(words)).toEqual([]);
		expect(unspacedMono(code)).toEqual([]);
	});

	it('finds the face set in the font shorthand, and each rule on its own', () => {
		const css =
			'h3,\nh4 { font: 600 12px var(--font-mono); }\n.b { font-family: var(--font-mono); word-spacing: normal }\n.c { font-family: var(--font-mono) }';
		expect(unspacedMono(css)).toEqual([
			{ line: 2, selector: 'h3, h4' },
			{ line: 4, selector: '.c' }
		]);
	});

	it('finds the face where it is given something to fall back on', () => {
		const css = '.count { font-family: var(--font-mono, ui-monospace, monospace); }';
		expect(unspacedMono(css)).toEqual([{ line: 1, selector: '.count' }]);
	});

	it('leaves rules that set another face, and properties that only end in word-spacing', () => {
		expect(unspacedMono('.a { font-family: var(--font-sans); }')).toEqual([]);
		expect(
			unspacedMono('.a { font-family: var(--font-mono); --x-word-spacing: 1px; }')
		).toHaveLength(1);
	});
});

describe('the mono face in src/', () => {
	/** Every stylesheet and component under src/, by its path from the repository's root. */
	function styled(dir: string): string[] {
		return readdirSync(dir).flatMap((name) => {
			const path = join(dir, name);
			if (statSync(path).isDirectory()) return styled(path);
			return /\.(svelte|css)$/.test(name) ? [path] : [];
		});
	}

	it('says how its words are spaced wherever it is set', () => {
		const found = styled('src').flatMap((path) =>
			unspacedMono(readFileSync(path, 'utf8')).map(
				({ line, selector }) =>
					`${path}:${line} ${selector}: add word-spacing: var(--mono-word) and letter-spacing: var(--mono-tracking), or word-spacing: normal for code and text that lines up by the character`
			)
		);
		expect(found).toEqual([]);
	});

	it('spaces the shared labels, times and tags as words', () => {
		const app = readFileSync('src/app.css', 'utf8');
		expect(app).toMatch(/--mono-word:\s*-[\d.]+em;/);
		expect(app).toMatch(/--mono-tracking:\s*-[\d.]+em;/);
		for (const rule of [/h3,\s*h4,\s*\.mono\s*\{([^}]*)\}/, /\.pill\s*\{([^}]*)\}/]) {
			const block = app.match(rule)?.[1] ?? '';
			expect(block).toContain('word-spacing: var(--mono-word)');
			expect(block).toContain('letter-spacing: var(--mono-tracking)');
		}
	});

	it('leaves code with the face’s own spacing, with the class or without', () => {
		const app = readFileSync('src/app.css', 'utf8');
		const block =
			app.match(/:is\(code, pre, samp\),\s*:is\(code, pre, samp\)\.mono\s*\{([^}]*)\}/)?.[1] ?? '';
		expect(block).toContain('word-spacing: normal');
		expect(block).toContain('letter-spacing: normal');
	});
});
