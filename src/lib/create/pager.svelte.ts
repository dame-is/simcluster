/**
 * Which stretch of the tape a grid on the music board in the Create room is
 * showing. A grid shows a bar at a time, or half a bar where it is narrow,
 * and this keeps which: it follows the tape while it plays, until someone
 * turns to a stretch themselves, and then stays there until the tape stops.
 *
 * ./Grid.svelte draws from it and ./Pager.svelte turns it.
 */

import { studio } from './studio.svelte.ts';
import { loopSteps } from './tape.ts';

export class Pages {
	/** How many steps are shown at once: a bar, or half of one. */
	per = $state(16);
	#page = $state(0);
	/** Whether someone turned to a stretch while the tape was playing. */
	#pinned = $state(false);

	readonly count = $derived(Math.ceil(loopSteps(studio.tape) / this.per));

	/** The stretch in view, counted from 0. */
	readonly shown = $derived.by(() => {
		const last = this.count - 1;
		if (studio.playing && studio.step >= 0 && !this.#pinned) {
			return Math.min(last, Math.floor(studio.step / this.per));
		}
		return Math.min(last, this.#page);
	});

	/** The first step in view. */
	readonly from = $derived(this.shown * this.per);

	turn(by: number) {
		this.#page = Math.min(this.count - 1, Math.max(0, this.shown + by));
		this.#pinned = studio.playing;
	}

	/** The tape stopped: the next time it plays, the grid follows it again. */
	rest() {
		// It stays on the stretch that was last in view.
		this.#page = this.shown;
		this.#pinned = false;
	}
}
