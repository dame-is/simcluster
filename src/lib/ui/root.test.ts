import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { present, SAYS, tell, wholePageLooks, type Root } from './root.ts';

/*
 * src/lib/ui/root.ts has the page's root told what is on the page, where a
 * rule once looked through the whole page to find out. These check the
 * telling with something standing in for the root, and hold the styles in
 * src/ to it: every word the root says is read by a rule, and no rule asks
 * whether the root has something in it.
 */

/** Something standing in for the root: what it says now, and each change made to it. */
function stand() {
	const said = new Map<string, string>();
	const changes: string[] = [];
	const root: Root = {
		setAttribute: (name, value) => {
			said.set(name, String(value));
			changes.push(`${name}=${value}`);
		},
		removeAttribute: (name) => {
			said.delete(name);
			changes.push(`-${name}`);
		}
	};
	return { root, said, changes };
}

describe('saying on the root that something is on the page', () => {
	it('says it while the thing is there, and stops once it has gone', () => {
		const { root, said } = stand();
		const gone = present(SAYS.player, root);

		expect(said.get(SAYS.player)).toBe('');
		gone();
		expect(said.has(SAYS.player)).toBe(false);
	});

	it('goes on saying it until the last of several has gone, in whichever order they go', () => {
		const { root, said, changes } = stand();
		// One page's bar is still there when the next page's arrives.
		const first = present(SAYS.bar, root);
		const second = present(SAYS.bar, root);
		first();
		expect(said.has(SAYS.bar)).toBe(true);
		second();
		expect(said.has(SAYS.bar)).toBe(false);

		// And the other way about: the old one goes before the new one comes.
		const third = present(SAYS.bar, root);
		third();
		const fourth = present(SAYS.bar, root);
		expect(said.has(SAYS.bar)).toBe(true);
		fourth();

		// Written only when it changes: on, off, on, off, on, off.
		expect(changes).toEqual([
			`${SAYS.bar}=`,
			`-${SAYS.bar}`,
			`${SAYS.bar}=`,
			`-${SAYS.bar}`,
			`${SAYS.bar}=`,
			`-${SAYS.bar}`
		]);
	});

	it('counts a thing’s going once, however often it is said', () => {
		const { root, said } = stand();
		const first = present(SAYS.tools, root);
		const second = present(SAYS.tools, root);
		first();
		first();
		first();

		expect(said.has(SAYS.tools)).toBe(true);
		second();
		expect(said.has(SAYS.tools)).toBe(false);
	});

	it('keeps each word, and each root, to itself', () => {
		const one = stand();
		const other = stand();
		const player = present(SAYS.player, one.root);
		present(SAYS.bar, one.root);
		present(SAYS.player, other.root);
		player();

		expect([...one.said.keys()]).toEqual([SAYS.bar]);
		expect([...other.said.keys()]).toEqual([SAYS.player]);
	});

	it('does nothing where there is no page, as when a component is drawn to a string', () => {
		// Vitest runs with no document, which is what the default root finds.
		const gone = present(SAYS.player);

		expect(gone).toBeTypeOf('function');
		expect(() => gone()).not.toThrow();
		expect(() => tell(SAYS.fold, 'folded')).not.toThrow();
	});
});

describe('saying something on the root with a value', () => {
	it('says the value, changes it, and stops where there is none', () => {
		const { root, said } = stand();
		tell(SAYS.fold, 'folded', root);
		tell(SAYS.side, 'left', root);
		expect(Object.fromEntries(said)).toEqual({ [SAYS.fold]: 'folded', [SAYS.side]: 'left' });

		tell(SAYS.fold, 'out', root);
		expect(said.get(SAYS.fold)).toBe('out');

		tell(SAYS.fold, undefined, root);
		tell(SAYS.side, undefined, root);
		expect(said.size).toBe(0);
	});
});

describe('wholePageLooks', () => {
	it('finds a rule that asks whether the root has something in it, however the root is named', () => {
		const css = [
			':root:has(.mini-player) {',
			'\t--player-space: 88px;',
			'}',
			'html:has(.paper > .sheet > .bar) { scroll-padding-top: 0; }',
			'@media (max-width: 760px) {',
			"\t:root:has(.dock[data-fold='folded']) { --dock-folded: 1; }",
			'}',
			'body:has(dialog[open]) { overflow: hidden; }'
		].join('\n');

		expect(wholePageLooks(css)).toEqual([1, 4, 6, 8]);
	});

	it('finds it behind whatever narrows the root first', () => {
		const css = [
			'html[data-travel]:has(.tile) { color: red; }',
			":root:not([data-theme='dark']):has(.a) { color: red; }",
			'html.still#top:has(.a) { color: red; }'
		].join('\n');

		expect(wholePageLooks(css)).toEqual([1, 2, 3]);
	});

	it('finds it as a component writes the root', () => {
		const component = [
			'<script lang="ts">',
			"\tconst rule = ':root:has(.mini-player)';",
			'</script>',
			'',
			'<style>',
			'\t:global(html):has(.paper > .sheet > .bar) {',
			'\t\tscroll-padding-top: 0;',
			'\t}',
			'\t:global(html:has(.bar)) .name {',
			'\t\tcolor: red;',
			'\t}',
			'</style>'
		].join('\n');

		expect(wholePageLooks(component, true)).toEqual([6, 9]);
	});

	it('leaves a :has() further in, which looks through that one thing only', () => {
		const css = [
			'.member:has(.open:hover) { color: red; }',
			'html[data-travel] .dock-strip:has(a) { color: red; }',
			':root .card:has(a):hover { color: red; }',
			'tbody tr:has(.t:hover) td { color: red; }',
			'.html:has(a), #body:has(a), .has-html:has(a) { color: red; }',
			':root[data-player] { --player-space: 88px; }',
			'/* Once this said :root:has(.mini-player). */'
		].join('\n');

		expect(wholePageLooks(css)).toEqual([]);
	});
});

describe('the root in src/', () => {
	/** Every stylesheet and component under src/, by its path from the repository's root. */
	function styled(dir: string): string[] {
		return readdirSync(dir).flatMap((name) => {
			const path = join(dir, name);
			if (statSync(path).isDirectory()) return styled(path);
			return /\.(svelte|css)$/.test(name) ? [path] : [];
		});
	}

	it('is never asked whether it has something in it', () => {
		const found = styled('src').flatMap((path) =>
			wholePageLooks(readFileSync(path, 'utf8'), path.endsWith('.svelte')).map(
				(line) =>
					`${path}:${line} has the browser look through the whole page each time anything on it changes: have the thing say it is there on the root instead (src/lib/ui/root.ts)`
			)
		);
		expect(found).toEqual([]);
	});

	it('has a rule that reads each thing it is told', () => {
		const rules =
			readFileSync('src/app.css', 'utf8') + readFileSync('src/lib/ui/RoomShell.svelte', 'utf8');
		for (const name of Object.values(SAYS)) {
			expect(rules, name).toMatch(new RegExp(`(?::root|html)[^{]*\\[${name}[\\]=]`));
		}
	});

	it('is told by the things themselves', () => {
		const tellers: Record<string, string> = {
			[SAYS.player]: 'src/lib/listening/MiniPlayer.svelte',
			[SAYS.tools]: 'src/lib/ui/Header.svelte',
			[SAYS.fold]: 'src/lib/ui/Header.svelte',
			[SAYS.side]: 'src/lib/ui/Header.svelte',
			[SAYS.bar]: 'src/lib/ui/RoomShell.svelte'
		};
		const key = (name: string) => Object.entries(SAYS).find(([, value]) => value === name)![0];
		for (const [name, path] of Object.entries(tellers)) {
			expect(readFileSync(path, 'utf8'), `${path} says ${name}`).toMatch(
				new RegExp(`(?:present|tell)\\(SAYS\\.${key(name)}\\b`)
			);
		}
		expect(Object.keys(tellers).sort()).toEqual(Object.values(SAYS).sort());
	});
});
