/**
 * How one of the group's spaces opens, so that it opens whole and not a
 * piece at a time. The rooms (./rooms.svelte.ts) and the spaces that open
 * in a room of their own (./pool.svelte.ts) each have one.
 *
 * A space can be shown (`ready`) once it has been read through, or once the
 * copy from the last visit has been brought back or, on a first visit, the
 * group's host has said what is in it (./copy.ts), and it is known of
 * everyone who has written in it whether they are hidden from the member
 * (src/lib/blocks) and what to call them. Anything still not known a few
 * seconds later is not waited for any longer.
 *
 * What has changed since the last visit comes in member by member. It is
 * held back until all of it has, or for a moment at most, and shows at once.
 * On a first visit that opened on the newest, the rest comes in a page and a
 * member at a time as well, and shows every so often: drawing hundreds of
 * lines again for each would have the page too busy to read them.
 */

import type { Sight } from '#lib/blocks/hidden.ts';

/**
 * The longest a space stays shut, once read, for what is not known yet about
 * the people in it, counted from when it was known who they are; and what it
 * is given all the same when reading the space took longer than that.
 */
const KNOW_MS = 5_000;
const LEAST_MS = 1_000;
/** The longest what has changed since the last visit, or what is still to come on a first, is held back, to show together. */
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
	/** When it was first known who has written in the space, if that was before there was anything to show. */
	#begunAt: number | undefined;
	/**
	 * How far the first read of all has got: how many members' records have
	 * been read, and of how many. It goes on after there is something to
	 * show, for a room that waits for more (`readyFor` in ./rooms.svelte.ts).
	 * Null with a copy from the last visit to show, and once it is over.
	 */
	progress = $state.raw<{ done: number; of: number } | null>(null);
	/** Whether it opened with only some of what there is. */
	#more = false;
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
	 * There is something to open on before everyone's records have been read,
	 * the copy from the last visit or what the group's host has: show that,
	 * and gather what turns out to differ from it. `cast` is asked for only
	 * once it shows, since whatever works it out may still have the answer
	 * from before. With `more`, some of it is still to come and there is a
	 * room that waits for that, so how far the read has got goes on being said.
	 */
	from(cast: () => readonly string[], more = false) {
		this.#more = more;
		if (!more) this.progress = null;
		this.show();
		this.deal(cast());
		this.#gather();
	}

	/** Hold back what changes for a moment, and with more still to come, for another after that. */
	#gather() {
		this.#gathering = setTimeout(() => {
			this.#release();
			if (this.#more) this.#gather();
		}, GATHER_MS);
	}

	/** The first read is about to go through this many members' records, and what else is to be known of them is being read as well. */
	begin(of: number) {
		if (this.#cast && !this.#more) return;
		this.progress = { done: 0, of };
		this.#begunAt ??= Date.now();
	}

	/** One of them has been read, or is no longer waited for. */
	step() {
		if (this.progress) this.progress = { ...this.progress, done: this.progress.done + 1 };
	}

	/** Everything has been read: hold nothing back any more, and show it all. */
	together() {
		this.#more = false;
		this.progress = null;
		this.#release();
	}

	/** That, or a moment has gone by. */
	#release() {
		clearTimeout(this.#gathering);
		this.#gathering = undefined;
		this.showHeld();
	}

	/** There is something to open with, and this is who is in it: wait only so long to know about them. */
	deal(cast: readonly string[]) {
		if (this.#cast) return;
		this.#cast = cast;
		const since = Date.now() - (this.#begunAt ?? Date.now());
		const wait = Math.max(LEAST_MS, KNOW_MS - since);
		this.#castTimer = setTimeout(() => (this.#waited = true), wait);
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
