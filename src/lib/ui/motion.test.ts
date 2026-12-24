import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { fade } from './motion.ts';

describe('fade', () => {
	it('goes from nothing to wholly there, over the time it is given', () => {
		const { css, duration } = fade(null as unknown as Element, { duration: 220 });
		expect(duration).toBe(220);
		expect(css?.(0, 1)).toBe('opacity: 0;');
		expect(css?.(0.5, 0.5)).toBe('opacity: 0.5;');
		expect(css?.(1, 0)).toBe('opacity: 1;');
	});

	it('asks nothing of the element, or of the page it is on', () => {
		// Whatever is read from the element fails the test. There is no page here either:
		// Svelte's own fade stops in Node, for want of the styles it asks the browser for.
		const node = new Proxy(
			{},
			{
				get: (_, name) => {
					throw new Error(`fade read ${String(name)} from the element`);
				}
			}
		) as Element;
		expect(() => fade(node).css?.(0.25, 0.75)).not.toThrow();
		expect(fade(node).css?.(0.25, 0.75)).toBe('opacity: 0.25;');
	});
});

describe('fades in src/', () => {
	/** Every component and script under src/, by its path from the repository's root. */
	function sources(folder = 'src'): string[] {
		return readdirSync(folder).flatMap((name) => {
			const path = join(folder, name);
			if (statSync(path).isDirectory()) return sources(path);
			return /\.(svelte|ts)$/.test(name) && !/\.test\.ts$/.test(name) ? [path] : [];
		});
	}

	it('are the site’s own, never Svelte’s, which has the browser restyle the page for each', () => {
		const SVELTES = /import\s*\{[^}]*\bfade\b[^}]*\}\s*from\s*'svelte\/transition'/;
		const found = sources().filter((path) => SVELTES.test(readFileSync(path, 'utf8')));
		expect(found, 'take fade from #lib/ui/motion.ts in these').toEqual([]);
	});
});
