import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { bareWindowHeights } from './window.ts';

describe('bareWindowHeights', () => {
	it('finds a height, a least height and a custom property written as 100dvh', () => {
		const css = [
			'.page {',
			'\theight: 100dvh;',
			'}',
			'',
			'main { min-height: calc(100dvh - var(--bar-h)); }',
			'.board { --bone-h: calc(100dvh - 2.5rem) }'
		].join('\n');
		expect(bareWindowHeights(css)).toEqual([
			{ line: 2, property: 'height' },
			{ line: 5, property: 'min-height' },
			{ line: 6, property: '--bone-h' }
		]);
	});

	it('takes the token, and the most a thing may be', () => {
		const css = [
			':root { --window-h: max(100dvh, 100svh); }',
			'.page { height: var(--window-h); }',
			'.log { height: calc(var(--window-h) - var(--chrome-h)); }',
			'.sheet { max-height: calc(100dvh - 32px); }',
			'.pop { max-height: min(380px, var(--room, calc(100dvh - 16px))); }'
		].join('\n');
		expect(bareWindowHeights(css)).toEqual([]);
	});

	it('leaves a part of the window, which no page is made to fit', () => {
		expect(bareWindowHeights('.game { height: min(400px, 52dvh); }')).toEqual([]);
	});

	it('names the line 100dvh is on, where a value runs over several', () => {
		const css = '.panel {\n\theight: min(\n\t\t70dvh,\n\t\tcalc(100dvh - 24px)\n\t);\n}';
		expect(bareWindowHeights(css)).toEqual([{ line: 4, property: 'height' }]);
	});

	it('reads a component’s style blocks and nothing else in it', () => {
		const component = [
			'<script lang="ts">',
			"\tconst tall = { height: '100dvh' };",
			'</script>',
			'',
			'<!-- height: 100dvh; -->',
			'<div style:height="100dvh"></div>',
			'',
			'<style>',
			'\t/* Once this said height: 100dvh; */',
			'\t.a:hover {',
			'\t\tmin-height: 100dvh;',
			'\t}',
			'</style>'
		].join('\n');
		expect(bareWindowHeights(component, true)).toEqual([{ line: 11, property: 'min-height' }]);
	});

	it('reads all of a stylesheet, whatever its comments name', () => {
		const css =
			'/* What one component needs lives in its own <style>. */\nbody {\n\tmin-height: 100dvh;\n}';
		expect(bareWindowHeights(css)).toEqual([{ line: 3, property: 'min-height' }]);
	});
});

describe('the window’s height in src/', () => {
	/** Every stylesheet and component under src/, by its path from the repository's root. */
	function styled(dir: string): string[] {
		return readdirSync(dir).flatMap((name) => {
			const path = join(dir, name);
			if (statSync(path).isDirectory()) return styled(path);
			return /\.(svelte|css)$/.test(name) ? [path] : [];
		});
	}

	it('is the token wherever something is made as tall as the window', () => {
		const found = styled('src').flatMap((path) =>
			bareWindowHeights(readFileSync(path, 'utf8'), path.endsWith('.svelte')).map(
				({ line, property }) =>
					`${path}:${line} ${property}: write var(--window-h) for 100dvh, so the page keeps its height when an iPhone's keyboard goes away`
			)
		);
		expect(found).toEqual([]);
	});

	it('is 100dvh, held to no less than the small window’s height', () => {
		const app = readFileSync('src/app.css', 'utf8');
		expect(app).toMatch(/--window-h:\s*max\(100dvh,\s*100svh\);/);
	});
});
