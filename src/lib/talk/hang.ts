/**
 * Where an emoji picker hangs (./EmojiPicker.svelte): under its button, its
 * right edge with the button's, or over it where there is no room under it.
 * One for emoji that go into a box, over its button, hangs clear of the box
 * as well.
 *
 * A phone's keyboard comes up over the foot of the window, and an iPhone also
 * slides the part in sight down it, so the room there is is what can be seen
 * and not the whole window (src/lib/ui/keyboard.ts has more on that). What is
 * fixed to the foot of the window stays under the keys, so `bottom` is still
 * measured from there. Where there is less room than the shortest a picker is
 * made, it reaches out of sight.
 *
 * Pure, so it can be tested.
 */

/** How far it keeps from what it hangs from, and from the edges of what is in sight. */
const GAP = 6;
const EDGE = 8;

export type Hung = {
	/** From the left of the window. */
	x: number;
	/** From the top of the window, for one under its button, or null. */
	top: number | null;
	/** From the foot of the window, for one over its button, or null. */
	bottom: number | null;
	/** How tall it can be there. */
	fits: number;
};

export function hang({
	button,
	clearOf = button,
	size,
	seen,
	windowHeight,
	least
}: {
	button: { top: number; bottom: number; right: number };
	/** A box to keep clear of, over the button. */
	clearOf?: { top: number };
	/** How big the picker is with all the room it wants. */
	size: { width: number; height: number };
	/** The part of the window in sight. */
	seen: { top: number; width: number; height: number };
	windowHeight: number;
	/** The shortest it is made, however little room there is. */
	least: number;
}): Hung {
	const end = seen.top + seen.height - EDGE;
	const foot = Math.min(Math.min(button.top, clearOf.top) - GAP, end);
	const head = Math.max(button.bottom + GAP, seen.top + EDGE);
	const under = end - head;
	const over = foot - (seen.top + EDGE);
	const down = size.height <= under || under >= over;
	return {
		x: Math.round(Math.max(EDGE, Math.min(button.right, seen.width - EDGE) - size.width)),
		top: down ? Math.round(head) : null,
		bottom: down ? null : Math.round(windowHeight - foot),
		fits: Math.round(Math.max(down ? under : over, least))
	};
}
