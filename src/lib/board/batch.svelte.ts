/**
 * Strokes drawn but not yet written. They are on the board at once, and are
 * written as one record after a pause in the drawing, or once there are a
 * lot of them, or when the page is left. So a word written by hand costs
 * the writer's server one write, not a dozen (a member's server allows only
 * so many writes an hour; docs/atproto.md).
 */

import { store } from '#lib/data/store.svelte.ts';
import type { Stroke } from '#lib/data/types.ts';
import { batchFull, QUIET_MS } from './board.ts';

export class Batch {
	/** The strokes waiting, oldest first. */
	strokes = $state.raw<Stroke[]>([]);

	#timer: ReturnType<typeof setTimeout> | undefined;

	add(stroke: Stroke) {
		this.strokes = [...this.strokes, stroke];
		if (batchFull(this.strokes)) this.flush();
		else this.wait();
	}

	/** Hold off writing for another pause: the person has started drawing again. */
	wait() {
		clearTimeout(this.#timer);
		if (this.strokes.length) this.#timer = setTimeout(() => this.flush(), QUIET_MS);
	}

	/** Write whatever is waiting, now. */
	flush() {
		clearTimeout(this.#timer);
		const strokes = this.strokes;
		if (!strokes.length) return;
		this.strokes = [];
		store.draw(strokes);
	}

	/** Take back the last stroke: one still waiting, or else the last one written. False when there is none. */
	undo(): boolean {
		if (this.strokes.length) {
			this.strokes = this.strokes.slice(0, -1);
			if (!this.strokes.length) clearTimeout(this.#timer);
			return true;
		}
		return store.undoStroke();
	}
}
