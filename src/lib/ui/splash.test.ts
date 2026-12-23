import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LEFT } from '#lib/update/version.ts';

/*
 * The script under the splash in src/app.html, run with stand-ins for the
 * browser: how far the bar has got as a page's files arrive, and what the
 * splash says when it is a new version that is loading. The drawing has its
 * own tests, in ./logo.test.ts.
 */

const shell = readFileSync('src/app.html', 'utf8');
const script = /<script>([^<]*splash\.test\.ts[\s\S]*?)<\/script>/.exec(shell)?.[1] ?? '';

const HOST = 'https://simcluster.net/_app/immutable/';

/** Runs it on a page that opens with these files, and hands back the splash and a way to say files are in. */
function splash(files: string[], { note = null as string | null, watches = true } = {}) {
	const bar = { hidden: true };
	const span = { textContent: 'simcluster.net is loading' };
	const style: Record<string, number> = {};
	const node = {
		dataset: {} as Record<string, string>,
		style: { setProperty: (name: string, value: number) => (style[name] = value) },
		querySelector: (what: string) => (what === 'i' ? bar : span)
	};
	let hear: (list: { getEntries: () => { name: string }[] }) => void = () => {};
	let watching = false;
	class Observer {
		constructor(heard: typeof hear) {
			hear = heard;
		}
		observe() {
			watching = true;
		}
		disconnect() {
			watching = false;
		}
	}
	const run = new Function('document', 'sessionStorage', 'PerformanceObserver', script);
	run(
		{
			getElementById: () => node,
			querySelectorAll: () => files.map((file) => ({ href: HOST + file }))
		},
		{ getItem: (key: string) => (key === LEFT ? note : null) },
		watches ? Observer : undefined
	);
	return {
		bar,
		span,
		node,
		far: () => style['--far'],
		watching: () => watching,
		arrive: (...names: string[]) =>
			hear({ getEntries: () => names.map((name) => ({ name: HOST + name })) })
	};
}

describe('the bar', () => {
	it('fills as the page’s own files arrive, the page itself being the first', () => {
		const { bar, far, arrive, watching } = splash(['a.js', 'b.js', 'c.css']);
		expect(bar.hidden).toBe(false);

		arrive('a.js');
		expect(far()).toBeCloseTo(0.5);
		arrive('b.js', 'c.css');
		expect(far()).toBe(1);
		expect(watching()).toBe(false);
	});

	it('takes no notice of anything else, or of a file it has counted', () => {
		const { far, arrive } = splash(['a.js', 'b.js', 'c.css']);
		arrive('a.js');
		arrive('a.js', 'elsewhere.png');
		expect(far()).toBeCloseTo(0.5);
	});

	it('is left out where the page names no files, or the browser can’t say', () => {
		expect(splash([]).bar.hidden).toBe(true);
		expect(splash(['a.js'], { watches: false }).bar.hidden).toBe(true);
	});
});

describe('the words', () => {
	it('say when it is a new version that is loading, and are only read out otherwise', () => {
		const { node, span } = splash(['a.js'], { note: '{}' });
		expect(node.dataset.new).toBe('');
		expect(span.textContent).toBe('Loading the new version');

		const plain = splash(['a.js']);
		expect(plain.node.dataset.new).toBeUndefined();
		expect(plain.span.textContent).toBe('simcluster.net is loading');
	});
});
