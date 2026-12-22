/**
 * What the reaction picker is open for (./ReactionPicker.svelte). There is
 * one picker for the whole site, not one a line, which in a chat of 400 lines
 * would be a great many emoji to draw for nothing.
 *
 * It is kept apart from the emoji and the tallies (./reacting.svelte.ts) so
 * that the layout, which every page loads, can look at it without them.
 */

import type { ReactionOn } from './reactions.ts';

/** What the picker is open for: the thing, what to call it, and the button it hangs from. */
export type PickFor = { on: ReactionOn; id: string; what: string; anchor: HTMLElement };

class Picker {
	for = $state.raw<PickFor | null>(null);

	open(target: PickFor) {
		this.for = target;
	}

	close() {
		this.for = null;
	}

	openFrom(anchor: HTMLElement | undefined): boolean {
		return !!anchor && this.for?.anchor === anchor;
	}
}

export const picker = new Picker();
