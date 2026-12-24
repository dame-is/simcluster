import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { LEFT, mayTry, readLeft } from '#lib/update/version.ts';

/*
 * The script under the splash in src/app.html, run with stand-ins for the
 * browser: how far the bar has got as a page's files arrive, what the splash
 * says when it is a new version that is loading, and what happens when the
 * page is an old one whose files are gone. The drawing has its own tests, in
 * ./logo.test.ts.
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

describe('a file that fails', () => {
	/** The page as it is in src/app.html, before the build has written its version in. */
	const THIS = '%sveltekit.version%';
	const NOW = Date.parse('2026-12-24T01:00:00Z');

	/**
	 * Has one of the page's files fail, on a server whose newest version is
	 * `newest` (or that can't be reached), and says how often the page was
	 * loaded again and what was left in the tab.
	 */
	async function fails(
		newest: string | Error,
		{ note = null as string | null, started = false, how = 'error', keeps = true } = {}
	) {
		const heard: Record<string, () => void> = {};
		const node = { isConnected: true, dataset: {}, querySelector: () => ({}) };
		const reload = vi.fn();
		const ask = vi.fn(async (_path: string, _init: RequestInit) => {
			if (newest instanceof Error) throw newest;
			if (started) node.isConnected = false;
			return { json: async () => ({ version: newest }) };
		});
		let left = note;
		const names = ['document', 'sessionStorage', 'addEventListener', 'fetch', 'location', 'Date'];
		new Function(...names, script)(
			{ getElementById: () => node, querySelectorAll: () => [] },
			{
				getItem: () => left,
				setItem: (key: string, value: string) => {
					if (!keeps || key !== LEFT) throw new Error();
					left = value;
				}
			},
			(type: string, listener: () => void) => (heard[type] = listener),
			ask,
			{ reload },
			{ now: () => NOW }
		);
		// One missing file seldom comes alone.
		heard[how]();
		heard[how]();
		await new Promise((done) => setTimeout(done));
		return { loads: reload.mock.calls.length, left, ask };
	}

	it.each(['error', 'unhandledrejection'])(
		'loads the page again, once, when there is a newer version (%s)',
		async (how) => {
			const { loads, left, ask } = await fails('newer', { how });
			expect(loads).toBe(1);
			expect(ask).toHaveBeenCalledExactlyOnceWith('/_app/version.json', { cache: 'no-store' });
			// What it leaves is read by the page that comes, and by this one if it comes again.
			expect(readLeft(left)).toMatchObject({ version: THIS, at: NOW });
			expect(mayTry(readLeft(left), THIS, NOW + 1)).toBe(false);
		}
	);

	it('leaves the page where it is when it is the newest, or there is no saying', async () => {
		expect((await fails(THIS)).loads).toBe(0);
		expect((await fails(new Error('offline'))).loads).toBe(0);
	});

	it('leaves a page that has started in the meantime', async () => {
		expect((await fails('newer', { started: true })).loads).toBe(0);
	});

	it.each([
		['one minute ago', 60_000, THIS],
		['eleven minutes ago', 11 * 60_000, THIS],
		['one minute ago, from another version', 60_000, 'older']
	])('tries again only as src/lib/update would: %s', async (_, ago, version) => {
		const note = JSON.stringify({ version, at: NOW - ago });
		const may = mayTry(readLeft(note), THIS, NOW);
		expect((await fails('newer', { note })).loads).toBe(may ? 1 : 0);
	});

	it('doesn’t load by itself where the tab can’t keep that it has', async () => {
		expect((await fails('newer', { keeps: false })).loads).toBe(0);
	});
});
