/*
 * What the page's root is told about what is on the page, so that a rule in
 * the styles can follow it: that the little player is out, that the dock has
 * a page's tools on it, how the dock is folded and into which corner, and
 * that the page is a room with its name on a bar across the top.
 *
 * Until 24 December 2026 the styles found these out for themselves, with
 * rules such as `:root:has(.mini-player)`. A rule like that has the browser
 * look through the whole page for the thing, and look again each time
 * anything anywhere on the page is added or taken away. On the Directory,
 * with its thirty thousand elements, one look took about 5 milliseconds on a
 * fast computer and 30 to 75 on a phone four times slower, and one was owed
 * on every frame in which a picture arrived.
 *
 * So the thing itself now says it is there (src/lib/listening/MiniPlayer.svelte,
 * src/lib/ui/Header.svelte and src/lib/ui/RoomShell.svelte), and the rules in
 * src/app.css and in RoomShell read the root's attributes. What they set, and
 * when, is as it was.
 *
 * Pure but for the root it writes on by default, so it can be tested with
 * something standing in for the element. `wholePageLooks` finds a rule of the
 * old kind, and root.test.ts runs it over src/ so that none comes back.
 */

import { cssOf } from '#lib/window.ts';

/** The root's attributes, by what each says. */
export const SAYS = {
	/** The little player is out along the foot of the page. */
	player: 'data-player',
	/** The dock has a page's tools on it, on a phone. */
	tools: 'data-dock-tools',
	/** The dock is folded into the mark ('folded'), or out of it for now ('out'). */
	fold: 'data-dock-fold',
	/** Which corner the mark is in, while the dock folds: 'left' or 'right'. */
	side: 'data-dock-side',
	/** The page is a room, with its name on a bar across the top. */
	bar: 'data-room-bar'
} as const;

/** As much of an element as saying something on it needs. */
export type Root = Pick<Element, 'setAttribute' | 'removeAttribute'>;

const here = (): Root | null => (typeof document === 'undefined' ? null : document.documentElement);

/** How many things on the page are asking the root to say each word. */
const asking = new WeakMap<Root, Map<string, number>>();

/**
 * Says `name` on the root for as long as something on the page asks for it,
 * and gives back what to call once that thing has gone. Counted, since one
 * page's bar can still be there when the next page's arrives: the root goes
 * on saying it until the last has gone.
 *
 * Made to be an element's attachment, `{@attach () => present(SAYS.player)}`,
 * which runs as the element is put on the page and is undone once it has
 * been taken off, after any leaving it does.
 */
export function present(name: string, root: Root | null = here()): () => void {
	if (!root) return () => {};
	const counts = asking.get(root) ?? new Map<string, number>();
	asking.set(root, counts);
	const now = (counts.get(name) ?? 0) + 1;
	counts.set(name, now);
	if (now === 1) root.setAttribute(name, '');
	let gone = false;
	return () => {
		if (gone) return;
		gone = true;
		const left = (counts.get(name) ?? 1) - 1;
		counts.set(name, left);
		if (left === 0) root.removeAttribute(name);
	};
}

/** Says `name` on the root with a value, or stops saying it where there is none. */
export function tell(name: string, value: string | undefined, root: Root | null = here()): void {
	if (!root) return;
	if (value === undefined) root.removeAttribute(name);
	else root.setAttribute(name, value);
}

/** The root, however a stylesheet or a component names it. */
const ROOT = '(?::root|html|body)';
/** `:global(html)`, as a component writes the root. */
const GLOBAL = new RegExp(`:global\\(\\s*(${ROOT})\\s*\\)`, 'g');
/**
 * The root with `:has(` in the same breath: nothing between them but what
 * narrows the root itself, such as `[data-travel]` or `:not(.still)`.
 */
const LOOKS = new RegExp(
	`(?<![\\w.#-])${ROOT}(?:\\[[^\\]]*\\]|:(?!has\\()[\\w-]+(?:\\([^()]*\\))?|[.#][\\w-]+)*:has\\(`,
	'g'
);

/**
 * The lines, counted from 1, of this stylesheet or this component's style
 * blocks where a rule asks whether the root has something in it: `:root:has(…)`,
 * `html:has(…)` and `body:has(…)`. Each has the browser look through the
 * whole page. A `:has()` further in, such as `.card:has(a)`, looks through
 * that one thing only and is left alone.
 */
export function wholePageLooks(text: string, component = false): number[] {
	const css = cssOf(text, component).replace(GLOBAL, '$1');
	return [...css.matchAll(LOOKS)].map((match) => css.slice(0, match.index).split('\n').length);
}
