/**
 * The group's shelf as the music board uses it: what is on it, which of its
 * tapes are the member's own, and saving, which is the one way a tape gets
 * there.
 *
 * Save writes the open tape to the shelf. The first time, a card asks
 * (./SaveCard.svelte), since it shows the tape to the whole group under the
 * member's name; after that Save changes the one on the shelf in place. The
 * same card says why, when a tape cannot be saved as it stands, and offers
 * signing in again where the sign-in falls short. A tape saved for the
 * first time flies to its place (./Flight.svelte).
 *
 * ./group.ts decides where a tape stands and what saving it does, and is
 * tested. This file joins it to the board's tapes (./studio.svelte.ts) and
 * to the rooms (src/lib/data/store.svelte.ts), which write the record.
 *
 * A write shows on the shelf at once and is taken back if the member's
 * server refuses it. The card says so then, and the rooms say why under the
 * room's name (src/lib/ui/RoomNotice.svelte).
 *
 * A sign-in from before the site kept tapes does not allow one to be
 * written. `short` says so before anything is tried, so that the member is
 * asked to sign in again there and then, and not told afterwards that
 * their server refused.
 */

import { account } from '#lib/atproto/account.svelte.ts';
import { store } from '#lib/data/store.svelte.ts';
import type { ShelfTape } from '#lib/data/types.ts';
import { cannotSave, standing, yours, type Mine, type Standing } from './group.ts';
import { bodyOf, sameMusic } from './record.ts';
import { studio } from './studio.svelte.ts';
import type { Tape } from './tape.ts';

/**
 * What the save card is showing: the question before a first save, that
 * the sign-in falls short (`refused` when a server has just said so), why
 * the tape cannot be saved as it stands, or that the member's server would
 * not keep it.
 */
export type Card =
	| { is: 'first'; from: ShelfTape | null; voices: boolean }
	| { is: 'short'; refused: boolean }
	| { is: 'cannot'; words: string }
	| { is: 'refused'; words: string };

/** Where on the screen something is, as a browser measures it. */
export type Box = { x: number; y: number; w: number; h: number };

const REFUSED = {
	put: 'Your server would not keep it, so it is not saved.',
	change: 'Your server would not keep the change, so the one on the shelf is as it was.'
};
const UNREACHED = 'That did not reach the shelf. Try again in a moment.';

class GroupShelf {
	/** The save card, while it is up. */
	card = $state.raw<Card | null>(null);
	/** A tape saved for the first time, on its way from the card to the shelf. */
	flight = $state.raw<{ id: string; tape: Tape; from: Box } | null>(null);
	/** The tape that has just arrived on the shelf, for a moment, so the shelf can show it land. */
	landed = $state<string | null>(null);
	#landing = 0;

	/** The tapes on the shelf, the one saved last first. Empty until the rooms have been read. */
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
	 * saved as, or the one it was taken from, until something on it changes.
	 */
	get here(): string | null {
		const { shelved, source } = studio.tape;
		const up = shelved && this.tapes.find((entry) => entry.id === shelved && this.isMine(entry));
		if (up) return up.id;
		const from = source && this.tapes.find((entry) => entry.id === source);
		return from && sameMusic(studio.tape, from.tape) ? from.id : null;
	}

	/** Where a tape stands with the shelf. Null when nobody is signed in as a member. */
	standing(tape: Tape): Standing | null {
		const me = store.me;
		return me ? standing(tape, this.tapes, me.id) : null;
	}

	/** Whether the open tape is on the shelf as it is here: the Save cap says so. */
	get saved(): boolean {
		if (studio.visiting) return false;
		const stand = this.standing(studio.tape);
		return stand?.is === 'up' && stand.same;
	}

	/**
	 * The member's own tapes: the ones this browser holds, the open one
	 * among them as it is this moment, and the ones they saved from somewhere
	 * else.
	 */
	get mine(): Mine[] {
		const open = studio.visiting ? [] : [studio.tape];
		const rest = studio.shelf.tapes.filter((tape) => tape.id !== studio.tape.id);
		return yours([...open, ...rest], this.tapes, store.me?.id ?? null);
	}

	/**
	 * Save the open tape: change the one on the shelf where it is there, and
	 * otherwise ask, once, before it goes up. What stands in the way is said
	 * on the card, which someone on a phone can see wherever on the board
	 * they are.
	 */
	save() {
		if (!studio.ready) return;
		const tape = studio.tape;
		const stand = this.standing(tape);
		if (!stand) {
			this.card = {
				is: 'cannot',
				words:
					'Saving puts a tape on the group’s shelf. Sign in as a member of the group to save one.'
			};
			return;
		}
		const why = cannotSave(stand);
		if (why) {
			this.card = { is: 'cannot', words: why };
		} else if (stand.is === 'up' && stand.same) {
			studio.say('Saved. It is on the group’s shelf.');
		} else if (this.short) {
			// A tape from a link is held on to, so that it is still here after signing in again.
			studio.hold();
			this.card = { is: 'short', refused: false };
		} else if (stand.is === 'up') {
			if (!store.changeTape(stand.id, bodyOf(tape))) {
				this.card = { is: 'refused', words: UNREACHED };
				return;
			}
			store.ifRefused(stand.id, () => this.#back('change'));
			studio.say('Saved.');
		} else if (stand.is === 'off') {
			this.card = {
				is: 'first',
				from: stand.from,
				voices: tape.tracks.some((track) => track.kind === 'voice')
			};
		}
	}

	/**
	 * The answer to the card's question: put the open tape on the shelf.
	 * `from` is where the card drew it, which is where it flies from.
	 */
	confirm(from: Box | null = null) {
		this.card = null;
		const stand = this.standing(studio.tape);
		// Something changed under the card: ask again from the start.
		if (stand?.is !== 'off' || this.short) return this.save();
		studio.hold();
		const tape = studio.tape;
		// It says what it was made from, whether or not that tape is on the shelf now.
		const id = store.putTape(bodyOf(tape), tape.source ?? null);
		if (!id) {
			this.card = { is: 'refused', words: UNREACHED };
			return;
		}
		store.ifRefused(id, () => this.#back('put'));
		studio.shelvedAs(tape.id, id);
		studio.say('Saved to the group’s shelf.');
		if (from) this.flight = { id, tape, from };
		else this.land(id);
	}

	/** Put the card away. */
	dismiss() {
		this.card = null;
	}

	/** The tape has reached the shelf: show it land, for a moment. */
	land(id: string) {
		this.flight = null;
		this.landed = id;
		clearTimeout(this.#landing);
		this.#landing = window.setTimeout(() => {
			if (this.landed === id) this.landed = null;
		}, 2400);
	}

	#back(as: keyof typeof REFUSED) {
		this.flight = null;
		this.landed = null;
		this.card = this.short
			? { is: 'short', refused: true }
			: { is: 'refused', words: `${REFUSED[as]} Why is said under the room’s name.` };
	}

	/**
	 * Delete one of the member's own tapes: off the shelf where it is saved,
	 * and out of this browser where it is held. There is no keeping one and
	 * not the other, since a tape that is saved is the one on the shelf.
	 */
	remove(one: Pick<Mine, 'tape' | 'entry' | 'local'>) {
		if (one.entry) this.takeDown(one.entry.id);
		else if (one.local) studio.removeTape(one.tape.id);
	}

	/** Delete one of the member's own tapes from the shelf, and this browser's copy of it with it. */
	takeDown(id: string) {
		store.removeTape(id);
		const here = [studio.tape, ...studio.shelf.tapes].filter((tape) => tape.shelved === id);
		for (const tape of new Set(here.map((tape) => tape.id))) studio.removeTape(tape);
	}
}

export const groupShelf = new GroupShelf();
