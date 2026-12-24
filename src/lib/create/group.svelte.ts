/**
 * The group's shelf as the music board uses it: what is on it, where each of
 * a member's saved tapes stands with it, and the things a member does to
 * it, which are putting one of their tapes up, changing the one it was put
 * up as, and taking one of their own down.
 *
 * ./group.ts decides where a tape stands and what putting it up does, and is
 * tested. This file joins it to the board's tapes (./studio.svelte.ts) and
 * to the rooms (src/lib/data/store.svelte.ts), which write the record.
 *
 * A write shows on the shelf at once and is taken back if the member's server
 * refuses it. The rooms say why under the room's name
 * (src/lib/ui/RoomNotice.svelte), and `refusal` here says so where the tape
 * was put up (./Shelf.svelte).
 *
 * A sign-in from before the site kept tapes does not allow one to be
 * written. `short` says so before anything is tried, so that the member is
 * asked to sign in again there and then, and not told afterwards that
 * their server refused.
 */

import { account } from '#lib/atproto/account.svelte.ts';
import { store } from '#lib/data/store.svelte.ts';
import type { ShelfTape } from '#lib/data/types.ts';
import { SHELF_EACH, standing, type Standing } from './group.ts';
import { bodyOf, sameMusic } from './record.ts';
import { studio } from './studio.svelte.ts';
import type { Tape } from './tape.ts';

/** What came of asking for something on the shelf: whether anything was written, and what to say. */
export type Told = { done: boolean; words: string };

/** What is said where a tape was put up, when the member's server would not keep it. */
const REFUSED = {
	put: 'Your server would not keep it, so it is not on the shelf.',
	change: 'Your server would not keep the change, so the one on the shelf is as it was.'
};

class GroupShelf {
	/** What was refused, when a tape just put up or changed was, until the next thing is asked of the shelf. */
	#refused = $state<keyof typeof REFUSED | null>(null);

	/**
	 * What to say of a tape that was just refused, or nothing. Why is with
	 * it: the sign-in, where that is what fell short, and otherwise whatever
	 * the rooms say under the room's name.
	 */
	get refusal(): string {
		const as = this.#refused;
		if (!as) return '';
		const why = this.short
			? 'Your sign-in does not allow it yet.'
			: 'Why is said under the room’s name.';
		return `${REFUSED[as]} ${why}`;
	}

	/** The tapes on the shelf, the one put up last first. Empty until the rooms have been read. */
	get tapes(): ShelfTape[] {
		return store.db.tapes;
	}

	isMine = (entry: ShelfTape) => entry.by.id === store.me?.id;

	/**
	 * Whether the member's sign-in falls short of what the shelf needs: it is
	 * from before the site asked for what it asks for now, or their server
	 * has just refused a write for want of permission. Signing in again mends
	 * both.
	 */
	get short(): boolean {
		return account.stale || !!store.shared?.short;
	}

	/**
	 * The tape on the shelf that is on the board: the one the open tape was
	 * put up as, or the one it was taken from, until something on it changes.
	 */
	get here(): string | null {
		const { shelved, source } = studio.tape;
		const up = shelved && this.tapes.find((entry) => entry.id === shelved && this.isMine(entry));
		if (up) return up.id;
		const from = source && this.tapes.find((entry) => entry.id === source);
		return from && sameMusic(studio.tape, from.tape) ? from.id : null;
	}

	/** Where one of the member's saved tapes stands with the shelf. Null when nobody is signed in as a member. */
	standing(tape: Tape): Standing | null {
		const me = store.me;
		return me ? standing(tape, this.tapes, me.id) : null;
	}

	/**
	 * Put one of the member's saved tapes on the shelf, or change the one it
	 * was put up as. What came of it is said on the deck too.
	 */
	put(tape: Tape): Told {
		this.#refused = null;
		const told = this.#put(tape);
		studio.say(told.words);
		return told;
	}

	/** Stop saying that something was refused: the member has gone on to something else. */
	heard() {
		this.#refused = null;
	}

	#back(as: keyof typeof REFUSED) {
		this.#refused = as;
		studio.say(REFUSED[as]);
	}

	#put(tape: Tape): Told {
		const no = (words: string): Told => ({ done: false, words });
		const stand = this.standing(tape);
		if (!stand) return no('The shelf is the group’s. Sign in as a member to put a tape on it.');
		if (this.short) {
			return no('Your sign-in does not allow tapes on the shelf yet. Sign in again to grant it.');
		}
		switch (stand.is) {
			case 'bare':
				return no('There is nothing on this tape to put up yet. Add a module first.');
			case 'full':
				return no(`You have ${SHELF_EACH} tapes up, which is all the shelf holds of one person’s.`);
			case 'unchanged':
				return no('This is the same as the tape it was made from. Change something on it first.');
		}
		const body = bodyOf(tape);
		if (stand.is === 'up') {
			if (stand.same) return no('It is on the shelf as it is here.');
			if (!store.changeTape(stand.id, body)) {
				return no('That did not reach the shelf. Try again in a moment.');
			}
			store.ifRefused(stand.id, () => this.#back('change'));
			return { done: true, words: 'The one on the shelf is changed.' };
		}
		// It says what it was made from, whether or not that tape is on the shelf now.
		const id = store.putTape(body, tape.source ?? null);
		if (!id) return no('That did not reach the shelf. Try again in a moment.');
		store.ifRefused(id, () => this.#back('put'));
		studio.shelvedAs(tape.id, id);
		return { done: true, words: 'It is on the group’s shelf.' };
	}

	/** Take one of the member's own tapes down. Their browser keeps its copy, if it has one. */
	takeDown(id: string) {
		this.#refused = null;
		store.removeTape(id);
		studio.say('It is off the group’s shelf.');
	}
}

export const groupShelf = new GroupShelf();
