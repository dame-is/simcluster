/**
 * What a member is looking at the group's shelf for, on Music's front
 * page: the words to find, the order, whose tapes and which instruments.
 * It is kept here and not in the page, so that going to the board and
 * coming back finds the shelf as it was left. It lasts as long as the tab:
 * a reload starts with the whole shelf, newest first.
 *
 * ./gallery.ts decides what shows, and is tested. ./Gallery.svelte draws
 * it.
 */

import { store } from '#lib/data/store.svelte.ts';
import type { ShelfTape } from '#lib/data/types.ts';
import { fitting, kindsOn, makersOn, shown, WHOLE, type Looking, type Maker } from './gallery.ts';
import { groupShelf } from './group.svelte.ts';
import type { Kind } from './tape.ts';

class Gallery {
	#chosen = $state.raw<Looking>(WHOLE);

	/** What was chosen, as far as it still fits what is on the shelf. */
	get looking(): Looking {
		return fitting(this.#chosen, groupShelf.tapes);
	}

	/** The tapes that show, in the order asked for. */
	get tapes(): ShelfTape[] {
		return shown(groupShelf.tapes, this.looking);
	}

	/** The instruments there are on the shelf to keep to. */
	get kinds(): Kind[] {
		return kindsOn(groupShelf.tapes);
	}

	/** Who has tapes on the shelf, the member first. */
	get makers(): Maker[] {
		return makersOn(groupShelf.tapes, store.me?.id ?? null);
	}

	set(change: Partial<Looking>) {
		this.#chosen = { ...this.looking, ...change };
	}

	/** Keep to tapes with an instrument, or stop keeping to it. */
	toggle(kind: Kind) {
		const kinds = this.looking.with;
		this.set({ with: kinds.includes(kind) ? kinds.filter((k) => k !== kind) : [...kinds, kind] });
	}

	/** Show the whole shelf again, in the order it is in. */
	clear() {
		this.set({ find: '', by: null, with: [] });
	}
}

export const gallery = new Gallery();
