/**
 * How one of the group's spaces opens, so that it opens whole and not a
 * piece at a time. The rooms (./rooms.svelte.ts) and the spaces that open
 * in a room of their own (./pool.svelte.ts) each have one.
 *
 * A space can be shown (`ready`) once it has been read through, or once
 * the copy from the last visit has been brought back (./copy.ts), and it is
 * known of everyone who has written in it whether they are hidden from the
 * member (src/lib/blocks) and what to call them. Anything still not known a
 * few seconds later is not waited for any longer.
 *
 * What has changed since the last visit comes in member by member. It is
 * held back until all of it has, or for a moment at most, and shows at once.
 */

import type { Sight } from '#lib/blocks/hidden.ts';

/** The longest a space stays shut, once read, for what is not known yet about the people in it. */
const KNOW_MS = 5_000;
/** The longest what has changed since the last visit is held back, to show together. */
const GATHER_MS = 1_500;

export type OpeningOptions = {
	/** How much of someone the member sees, or `wait` while it is not known. */
	sight?: (did: string) => Sight;
	/** Whether there is anything to call the members by yet, so names do not change under the reader. */
	named?: () => boolean;
};

export class Opening {
	#sight: (did: string) => Sight;
	#named: () => boolean;
	/** Goes up when what is shown changes: whatever shows it reads this, to look again. */
	#version = $state(0);
	/** Everyone who had written in what it opened with. Null until there is something to open with. */
	#cast = $state.raw<readonly string[] | null>(null);
	/** Whether what is not known yet about them has been waited for long enough. */
	#waited = $state(false);
	#castTimer: ReturnType<typeof setTimeout> | undefined;
	/**
	 * How far the first read of all has got: how many members' records have
	 * been read, and of how many. Null with a copy from the last visit to
	 * show, and once it is over.
	 */
	progress = $state.raw<{ done: number; of: number } | null>(null);
	/** Set while what has changed since the last visit is held back. */
	#gathering: ReturnType<typeof setTimeout> | undefined;
	/** Whether anything has been. */
	#gathered = false;

	constructor({ sight = () => null, named = () => true }: OpeningOptions = {}) {
		this.#sight = sight;
		this.#named = named;
	}

	/**
	 * Whether there is something whole to show. Once so, it stays so:
	 * someone new to the space, or a name that changes, does not shut it.
	 */
	ready = $derived.by(() => {
		if (this.#waited) return true;
		return (
			this.#cast !== null && this.#named() && this.#cast.every((did) => this.#sight(did) !== 'wait')
		);
	});

	/** Read by whatever shows the space, so that it looks again when this changes: a number that goes up. */
	watch(): number {
		return this.#version;
	}

	/** What is held has changed, and it shows now. */
	show() {
		this.#gathered = false;
		this.#version++;
	}

	/** Something read has changed: show it, or hold it back to show with the rest. */
	changed() {
		if (this.#gathering) this.#gathered = true;
		else this.#version++;
	}

	/** Show what has been held back so far, if anything has, and go on holding back the rest. */
	showHeld() {
		if (this.#gathered) this.show();
	}

	/**
	 * There is a copy from the last visit to open on: show that, and gather
	 * what has changed since. `cast` is asked for only once the copy shows,
	 * since whatever works it out may still have the answer from before.
	 */
	from(cast: () => readonly string[]) {
		this.show();
		this.deal(cast());
		this.#gathering = setTimeout(() => this.together(), GATHER_MS);
	}

	/** The first read is about to go through this many members' records. */
	begin(of: number) {
		if (!this.#cast) this.progress = { done: 0, of };
	}

	/** One of them has been read, or is no longer waited for. */
	step() {
		if (this.progress) this.progress = { ...this.progress, done: this.progress.done + 1 };
	}

	/** Everything has been read, or a moment has gone by: hold nothing back any more, and show it all. */
	together() {
		clearTimeout(this.#gathering);
		this.#gathering = undefined;
		this.progress = null;
		this.showHeld();
	}

	/** There is something to open with, and this is who is in it: wait only so long to know about them. */
	deal(cast: readonly string[]) {
		if (this.#cast) return;
		this.#cast = cast;
		this.#castTimer = setTimeout(() => (this.#waited = true), KNOW_MS);
	}

	/** Open with whatever there is: the space could not be read, and the page should say so. */
	anyway() {
		this.#waited = true;
	}

	close() {
		clearTimeout(this.#castTimer);
		clearTimeout(this.#gathering);
		this.#gathering = undefined;
	}
}
