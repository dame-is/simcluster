/**
 * How one of the group's spaces opens, so that it opens whole and not a
 * piece at a time. The rooms (./rooms.svelte.ts) and the spaces that open
 * in a room of their own (./pool.svelte.ts) each have one.
 *
 * A space can be shown (`ready`) once it has been read through, or once the
 * copy from the last visit has been brought back or, on a first visit, the
 * group's host has said what is in it (./copy.ts), and it is known of
 * everyone who has written in it whether they are hidden from the member
 * (src/lib/blocks) and what to call them. What is still not known of a few
 * of them some seconds later is not waited for any longer.
 *
 * It does not open while most of them are missing, though: someone not known
 * yet is left out, so the member would find only what they wrote themselves,
 * in rooms that look empty and are not. It opens on that only when it has
 * been shut for a long while, and either way says who it is still waiting for
 * (`awaited`), for the page to say so (src/lib/ui/StillLoading.svelte).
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
/** The longest it stays shut because most of the people in it are missing, counted the same way. */
const MOST_MS = 15_000;
/** The longest what has changed since the last visit, or what is still to come on a first, is held back, to show together. */
const GATHER_MS = 1_500;

export type OpeningOptions = {
	/** How much of someone the member sees, or `wait` while it is not known. */
	sight?: (did: string) => Sight;
	/** Whether there is anything to call the members by yet, so names do not change under the reader. */
	named?: () => boolean;
	/** Whether what someone wrote has not been read yet, and may still come. */
	coming?: (did: string) => boolean;
	/** Told once, when the space first has something whole to show. */
	opened?: () => void;
};

export class Opening {
	#sight: (did: string) => Sight;
	#named: () => boolean;
	#coming: (did: string) => boolean;
	#tell: (() => void) | undefined;
	/** Goes up when what is shown changes: whatever shows it reads this, to look again. */
	#version = $state(0);
	/** Everyone who had written in what it opened with. Null until there is something to open with. */
	#cast = $state.raw<readonly string[] | null>(null);
	/** Whether what is not known yet about them has been waited for long enough. */
	#waited = $state(false);
	#castTimer: ReturnType<typeof setTimeout> | undefined;
	/** Everyone whose records the visit's first round went to read. */
	#listed = $state.raw<readonly string[] | null>(null);
	/** Whether to open with whatever there is. */
	#anyway = $state(false);
	#anywayTimer: ReturnType<typeof setTimeout> | undefined;
	/** Whether it has been open. */
	#opened = false;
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

	constructor({
		sight = () => null,
		named = () => true,
		coming = () => false,
		opened
	}: OpeningOptions = {}) {
		this.#sight = sight;
		this.#named = named;
		this.#coming = coming;
		this.#tell = opened;
	}

	#people = $derived([...new Set([...(this.#cast ?? []), ...(this.#listed ?? [])])]);

	/**
	 * Whose writing is not showing yet, and may still: it has not been read,
	 * or it is not known whether they are hidden. Only of those the space
	 * opened with or was reading as it did, so nobody who first writes later
	 * is counted.
	 */
	awaited = $derived.by((): readonly string[] => {
		void this.#version;
		return this.#people.filter((did) => this.#coming(did) || this.#sight(did) === 'wait');
	});

	/**
	 * Whether there is something whole to show. Once so, it stays so:
	 * someone new to the space, or a name that changes, does not shut it.
	 */
	ready = $derived.by(() => {
		if (this.#anyway || this.#opened) return true;
		const cast = this.#cast;
		if (!cast || this.awaited.length * 2 > this.#people.length) return false;
		this.#opened =
			this.#waited || (this.#named() && cast.every((did) => this.#sight(did) !== 'wait'));
		if (this.#opened) this.#told();
		return this.#opened;
	});

	/** Whether it has been shut for as long as it may be (MOST_MS), or could not be read: nothing more is to be waited for. */
	get overdue(): boolean {
		return this.#anyway;
	}

	/** Whoever asked to be told that it has opened is, the once. */
	#told() {
		const tell = this.#tell;
		this.#tell = undefined;
		tell?.();
	}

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

	/**
	 * A read is about to go through this many repos, and what else is to be
	 * known of the people whose they are (`who`) is being read as well.
	 */
	begin(of: number, who: readonly string[] = []) {
		this.#listed ??= who;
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

	/** There is something to open with, and this is who is in it, but for the member: wait only so long to know about them. */
	deal(cast: readonly string[]) {
		if (this.#cast) return;
		this.#cast = cast;
		const since = Date.now() - (this.#begunAt ?? Date.now());
		const left = (most: number) => Math.max(LEAST_MS, most - since);
		this.#castTimer = setTimeout(() => (this.#waited = true), left(KNOW_MS));
		this.#anywayTimer = setTimeout(() => this.anyway(), left(MOST_MS));
	}

	/** Open with whatever there is: the space could not be read, or most of it is a long time coming, and the page should say so. */
	anyway() {
		this.#anyway = true;
		this.#told();
	}

	close() {
		clearTimeout(this.#castTimer);
		clearTimeout(this.#anywayTimer);
		clearTimeout(this.#gathering);
		this.#gathering = undefined;
	}
}
