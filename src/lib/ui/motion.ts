/**
 * How things move, for what a stylesheet cannot do alone: something that comes
 * into the page or leaves it, a list that changes its order, a number that
 * changes. The lengths and curves are the tokens in src/app.css again, as
 * numbers, since a Svelte transition is given numbers.
 *
 * Everything here stands still where less motion is asked for. The rule at the
 * end of src/app.css does not reach these: they are drawn by the browser's
 * animation engine.
 */

import { flip } from 'svelte/animate';
import { prefersReducedMotion } from 'svelte/motion';
import type { AnimationConfig } from 'svelte/animate';
import type { TransitionConfig } from 'svelte/transition';

export const QUICK = 180;
export const PANEL = 240;
export const TRAVEL = 340;

/** A cubic-bezier curve as a function of time. */
function bezier(x1: number, y1: number, x2: number, y2: number): (t: number) => number {
	const at = (a: number, b: number, s: number) =>
		3 * a * s * (1 - s) * (1 - s) + 3 * b * s * s * (1 - s) + s * s * s;
	return (t) => {
		if (t <= 0) return 0;
		if (t >= 1) return 1;
		// Which point along the curve is at this time: halved until it is near enough.
		let low = 0;
		let high = 1;
		let s = t;
		for (let i = 0; i < 20; i++) {
			const x = at(x1, x2, s);
			if (Math.abs(x - t) < 1e-4) break;
			if (x < t) low = s;
			else high = s;
			s = (low + high) / 2;
		}
		return at(y1, y2, s);
	};
}

/** Arriving: quick off the mark, then settling (--ease-soft). */
export const soft = bezier(0.22, 1, 0.36, 1);
/** Leaving: gathering speed as it goes (--ease-exit). */
export const exit = bezier(0.4, 0, 1, 1);
/** Going from one place to another, seen all the way (--ease-move). */
export const move = bezier(0.3, 0.1, 0.1, 1);

/** The same three as a stylesheet writes them, for the browser's own animations. */
export const EASE = {
	soft: 'cubic-bezier(0.22, 1, 0.36, 1)',
	exit: 'cubic-bezier(0.4, 0, 1, 1)',
	move: 'cubic-bezier(0.3, 0.1, 0.1, 1)'
} as const;

/** Whether less motion is asked for. */
export const still = () => prefersReducedMotion.current;

const ms = (duration: number) => (still() ? 0 : duration);

type Way = { direction?: 'in' | 'out' | 'both' };

/** Whether a transition is on its way in (a two-way one counts as arriving). */
const arriving = (options?: Way) => options?.direction !== 'out';

/**
 * Something that opens its own space as it comes and closes it as it goes, so
 * that nothing beside it jumps. Down the page by default, or across it
 * (`axis`). In a grid or a column with gaps, the gap it adds is opened and
 * closed with it.
 *
 * It is not for a row of a list that moves its rows (`moved`): the other rows
 * make the room there, and it would be made twice. Such a row comes in by
 * `rise` or `pop`.
 */
export function fold(
	node: HTMLElement,
	{ axis = 'y', duration }: { axis?: 'x' | 'y'; duration?: number } = {},
	options?: Way
): TransitionConfig {
	const coming = arriving(options);
	const style = getComputedStyle(node);
	const opacity = +style.opacity;
	const down = axis === 'y';
	const size = parseFloat(down ? style.height : style.width);
	const sides = down ? (['top', 'bottom'] as const) : (['left', 'right'] as const);
	const padding = sides.map((side) => parseFloat(style.getPropertyValue(`padding-${side}`)));
	const margin = sides.map((side) => parseFloat(style.getPropertyValue(`margin-${side}`)));
	const border = sides.map((side) => parseFloat(style.getPropertyValue(`border-${side}-width`)));
	// The gap a grid or a column puts beside it: taken back while it is closed.
	const parent = node.parentElement ? getComputedStyle(node.parentElement) : null;
	const gap = parent ? parseFloat(down ? parent.rowGap : parent.columnGap) || 0 : 0;
	const [first, last] = sides;
	const length = down ? 'height' : 'width';

	return {
		duration: ms(duration ?? (coming ? PANEL : QUICK)),
		easing: coming ? soft : exit,
		css: (t, u) =>
			`overflow: hidden;` +
			`min-${length}: 0;` +
			`opacity: ${Math.min(t * 1.6, 1) * opacity};` +
			`${length}: ${t * size}px;` +
			`padding-${first}: ${t * padding[0]}px;` +
			`padding-${last}: ${t * padding[1]}px;` +
			`margin-${first}: ${t * margin[0]}px;` +
			`margin-${last}: ${t * margin[1] - u * gap}px;` +
			`border-${first}-width: ${t * border[0]}px;` +
			`border-${last}-width: ${t * border[1]}px;`
	};
}

/** How long the tint on something new takes to dry, in milliseconds. */
const DRY = 2600;

/**
 * Something that has just arrived in a list while the page was open. It is
 * tinted with the room's ink for a moment, and the tint dries away.
 *
 * By itself it opens its own space, as `fold` does. In a list that moves its
 * rows (`moved`) the rows part for it (`parted`), and it appears in the gap
 * they leave.
 */
export function fresh(
	node: HTMLElement,
	{ parted = false }: { parted?: boolean } = {},
	options?: Way
): TransitionConfig {
	const ink = 'var(--room, var(--text-accent))';
	play(
		node,
		[
			{
				offset: 0,
				backgroundColor: `color-mix(in srgb, ${ink} 18%, var(--bg-elevated))`,
				borderColor: `color-mix(in srgb, ${ink} 55%, var(--bg-elevated))`
			}
		],
		{ duration: DRY, easing: EASE.soft }
	);
	return parted ? rise(node, { y: 0, delay: 100 }, options) : fold(node, {}, options);
}

/**
 * Something that comes up a little way into its place, and leaves by fading
 * where it stands. It moves by `translate`, which is added to whatever else has
 * moved the element.
 */
export function rise(
	node: Element,
	{ y = 10, delay = 0, duration }: { y?: number; delay?: number; duration?: number } = {},
	options?: Way
): TransitionConfig {
	const coming = arriving(options);
	const opacity = +getComputedStyle(node).opacity;
	return {
		delay: still() ? 0 : delay,
		duration: ms(duration ?? (coming ? PANEL : QUICK)),
		easing: coming ? soft : exit,
		css: (t, u) => `opacity: ${t * opacity};` + (coming && y ? `translate: 0 ${u * y}px;` : '')
	};
}

/**
 * Something that fades in where it stands, or fades out of it.
 *
 * Svelte's own `fade` asks the browser how see-through the element is, so as
 * to fade only as far as that, and to answer, the browser works out the
 * styles of the whole page again: once for everything that fades. A list
 * whose every row fades something in as it arrives, a name on each of the
 * Directory's several hundred cards say, spent most of the time it took to
 * open doing that. This one asks nothing, so it is for what is wholly there
 * once it has arrived, which is everything that fades by itself here.
 */
export function fade(
	_node: Element,
	{ duration = PANEL }: { duration?: number } = {}
): TransitionConfig {
	return { duration: ms(duration), css: (t) => `opacity: ${t};` };
}

/** What a panel says giving way to something else: the old words go quickly, and the new come in after them. */
export function swap(node: Element, _: object = {}, options?: Way): TransitionConfig {
	const coming = arriving(options);
	const opacity = +getComputedStyle(node).opacity;
	return {
		delay: coming && !still() ? 90 : 0,
		duration: ms(coming ? QUICK : 90),
		easing: coming ? soft : exit,
		css: (t) => `opacity: ${t * opacity};`
	};
}

/**
 * Something small that grows into its place and shrinks out of it.
 *
 * It keeps whatever has already moved it: one that leaves a list that moves its
 * rows (`moved`) is held where it stood by a transform, and a size that
 * replaced that would send it off to one side first.
 */
export function pop(
	node: Element,
	{ delay = 0, duration }: { delay?: number; duration?: number } = {},
	options?: Way
): TransitionConfig {
	const coming = arriving(options);
	const style = getComputedStyle(node);
	const opacity = +style.opacity;
	const held = style.transform === 'none' ? '' : `${style.transform} `;
	return {
		delay: still() ? 0 : delay,
		duration: ms(duration ?? (coming ? PANEL : QUICK)),
		easing: coming ? soft : exit,
		css: (t) => `opacity: ${t * opacity}; transform: ${held}scale(${0.4 + 0.6 * t});`
	};
}

/**
 * One line of words or one figure giving way to the next. `way` is 1 for upward
 * and -1 for downward, read when the roll starts.
 */
export function roll(
	node: Element,
	{ way = () => 1, delay = 0 }: { way?: () => number; delay?: number } = {},
	options?: Way
): TransitionConfig {
	const coming = arriving(options);
	const by = way() * (coming ? 0.6 : -0.6);
	return {
		delay: still() || !coming ? 0 : 40 + delay,
		duration: ms(coming ? PANEL : QUICK),
		easing: coming ? soft : exit,
		css: (t, u) => `opacity: ${t}; transform: translateY(${u * by}em);`
	};
}

/**
 * A row of a list going to its new place when the list changes. The rows set
 * off one after another (`i` is the row's place in the list), the first six of
 * them; the rest go with the sixth. A row that leaves is lifted out of the list
 * where it stands, so the others close up over its place while it goes.
 */
export function moved(
	node: Element,
	ends: { from: DOMRect; to: DOMRect },
	{ i = 0 }: { i?: number } = {}
): AnimationConfig {
	if (still()) return { duration: 0 };
	const config = flip(node, ends, { delay: Math.min(i, 5) * 18, duration: TRAVEL, easing: move });
	// A row that goes past others goes over them and not under.
	const { from, to } = ends;
	const far =
		Math.abs(from.top - to.top) > to.height * 1.5 || Math.abs(from.left - to.left) > to.width * 1.5;
	const { css } = config;
	if (!far || !css) return config;
	return { ...config, css: (t, u) => `${css(t, u)} position: relative; z-index: 1;` };
}

/**
 * Run one of the browser's own animations on an element, for a move that
 * belongs to a press and not to anything coming or going.
 */
export function play(
	node: Element | null | undefined,
	keyframes: Keyframe[],
	options: KeyframeAnimationOptions
): Animation | undefined {
	if (!node || still() || typeof node.animate !== 'function') return undefined;
	return node.animate(keyframes, options);
}

/**
 * Put on a group of buttons of which one is pressed, this adds a thumb that
 * wears the pressed look and slides to whichever that is (the `.switch` rules
 * in src/motion.css). It finds the pressed button by `aria-pressed`, and
 * follows it when that changes or the group changes size.
 */
export function thumb(group: HTMLElement): () => void {
	const mark = document.createElement('i');
	mark.className = 'thumb';
	mark.setAttribute('aria-hidden', 'true');
	group.prepend(mark);

	const place = (slide: boolean) => {
		const on = group.querySelector<HTMLElement>(':scope > [aria-pressed="true"]');
		mark.hidden = !on;
		if (!on) return;
		// Put there in one go when it is not a press that moved it.
		if (!slide) mark.style.transition = 'none';
		mark.style.width = `${on.offsetWidth}px`;
		mark.style.height = `${on.offsetHeight}px`;
		mark.style.translate = `${on.offsetLeft}px ${on.offsetTop}px`;
		if (!slide) {
			void mark.offsetWidth;
			mark.style.transition = '';
		}
	};

	place(false);
	const pressed = new MutationObserver(() => place(true));
	pressed.observe(group, { attributes: true, attributeFilter: ['aria-pressed'], subtree: true });
	const sized = new ResizeObserver(() => place(false));
	sized.observe(group);

	return () => {
		pressed.disconnect();
		sized.disconnect();
		mark.remove();
	};
}
