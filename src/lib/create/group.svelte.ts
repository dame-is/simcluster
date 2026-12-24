/**
 * The group's shelf as the music board uses it: what is on it, where the
 * open tape stands with it, and the two things a member does to it, which
 * are putting the open tape up and taking one of their own down.
 *
 * ./group.ts decides what putting a tape up does and is tested. This file
 * joins it to the board's tape (./studio.svelte.ts) and to the rooms
 * (src/lib/data/store.svelte.ts), which write the record.
 *
 * A write shows on the shelf at once and is taken back if the member's server
 * refuses it. The rooms say why under the room's name
 * (src/lib/ui/RoomNotice.svelte), and `refusal` here says so where the tape
 * was put up, which is a long way down the page from there.
 */

import { store } from '#lib/data/store.svelte.ts';
import type { ShelfTape } from '#lib/data/types.ts';
import { putting, SHELF_EACH, type Putting } from './group.ts';
import { bodyOf, sameMusic, shelvable } from './record.ts';
import { studio } from './studio.svelte.ts';

/** What came of asking for something on the shelf: whether anything was written, and what to say. */
export type Told = { done: boolean; words: string };

/** What is said where a tape was put up, when the member's server would not keep it. */
const REFUSED = {
	put: 'Your server would not keep it, so it is not on the shelf. Why is said under the room’s name.',
	change:
		'Your server would not keep the change, so the one on the shelf is as it was. Why is said under the room’s name.'
};

class GroupShelf {
	/** Set when a tape just put up or changed was refused, until the next thing is asked of the shelf. */
	refusal = $state('');

	/** The tapes on the shelf, the one put up last first. Empty until the rooms have been read. */
	get tapes(): ShelfTape[] {
		return store.db.tapes;
	}

	isMine = (entry: ShelfTape) => entry.by.id === store.me?.id;

	/** The tape on the shelf that the open one was put up as, while it is there and the member's own. */
	get up(): ShelfTape | null {
		const id = studio.tape.shelved;
		if (!id) return null;
		return this.tapes.find((entry) => entry.id === id && this.isMine(entry)) ?? null;
	}

	/** The tape on the shelf that the open one was made from, while it is there. */
	get source(): ShelfTape | null {
		const id = studio.tape.source;
		return id ? (this.tapes.find((entry) => entry.id === id) ?? null) : null;
	}

	/**
	 * The tape on the shelf that is on the board: the one the open tape was
	 * put up as, or the one it was taken from, until something on it changes.
	 */
	get here(): string | null {
		if (this.up) return this.up.id;
		return this.untouched ? (this.source?.id ?? null) : null;
	}

	/** What putting the open tape up would do. Null when nobody is signed in as a member. */
	get next(): Putting | null {
		const me = store.me;
		return me ? putting(studio.tape, this.tapes, me.id) : null;
	}

	/** Whether there is anything on the open tape to put up. */
	get shelvable(): boolean {
		return shelvable(studio.tape);
	}

	/** Whether the open tape is on the shelf just as it is here. */
	get same(): boolean {
		const up = this.up;
		return !!up && sameMusic(studio.tape, up.tape);
	}

	/** Whether the open tape is still just the one on the shelf it was made from, with nothing changed. */
	get untouched(): boolean {
		const source = this.source;
		return !this.up && !!source && sameMusic(studio.tape, source.tape);
	}

	/** Where the open tape stands with the shelf, in words, and what can be done about it. */
	get standing(): { words: string; act?: 'put' | 'change' } {
		const name = studio.tape.name;
		const next = this.next;
		if (!next) return { words: 'Sign in as a member of the group to put a tape on the shelf.' };
		if (this.up) {
			return this.same
				? { words: `“${name}” is on the shelf as it is here.` }
				: { words: `“${name}” is on the shelf, and it has changed here since.`, act: 'change' };
		}
		if (studio.visiting && studio.guest) {
			return {
				words: `“${name}” is ${studio.guest.by}’s, from this shelf. What you make of it can go up as made from theirs.`
			};
		}
		if (!this.shelvable) {
			// A tape of voices alone has modules on it, and none of them can go up.
			return {
				words: studio.tape.tracks.length
					? `A voice’s take stays in this browser. Add another module to “${name}” and it can go on the shelf.`
					: `Add a module to “${name}” and it can go on the shelf.`
			};
		}
		if (next.as === 'full') {
			return {
				words: `You have ${SHELF_EACH} tapes up, which is all the shelf holds of one person’s. Take one down to put another up.`
			};
		}
		if (this.untouched) {
			return {
				words: `“${name}” is the same as the tape it was made from. Change something on it and it can go up as made from that one.`
			};
		}
		return { words: `“${name}” is not on the shelf.`, act: 'put' };
	}

	/**
	 * Put the open tape on the shelf, or change the one it was put up as. What
	 * came of it is said on the deck too.
	 */
	put(): Told {
		this.refusal = '';
		const told = this.#put();
		studio.say(told.words);
		return told;
	}

	/** Stop saying that something was refused: the member has gone on to something else. */
	heard() {
		this.refusal = '';
	}

	#refused(as: keyof typeof REFUSED) {
		this.refusal = REFUSED[as];
		studio.say(REFUSED[as]);
	}

	#put(): Told {
		const how = this.next;
		const no = (words: string): Told => ({ done: false, words });
		if (!how) return no('The shelf is the group’s. Sign in as a member to put a tape on it.');
		if (!this.shelvable)
			return no('There is nothing on this tape to put up yet. Add a module first.');
		if (how.as === 'full') {
			return no(`You have ${SHELF_EACH} tapes up, which is all the shelf holds of one person’s.`);
		}
		if (this.untouched) {
			return no('This is the same as the tape it was made from. Change something on it first.');
		}
		const body = bodyOf(studio.tape);
		if (how.as === 'change') {
			if (!store.changeTape(how.id, body)) {
				return no('That did not reach the shelf. Try again in a moment.');
			}
			store.ifRefused(how.id, () => this.#refused('change'));
			return { done: true, words: 'The one on the shelf is changed.' };
		}
		const id = store.putTape(body, how.from);
		if (!id) return no('That did not reach the shelf. Try again in a moment.');
		store.ifRefused(id, () => this.#refused('put'));
		studio.shelvedAs(id);
		return { done: true, words: 'It is on the group’s shelf.' };
	}

	/** Take one of the member's own tapes down. Their browser keeps its copy, if it has one. */
	takeDown(id: string) {
		this.refusal = '';
		store.removeTape(id);
		studio.say('It is off the group’s shelf.');
	}
}

export const groupShelf = new GroupShelf();
