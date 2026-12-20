/**
 * Who is where.
 *
 * Each member's tab keeps a presence record in the rooms space saying which
 * room they are in, rewritten every minute and a half while the tab is open
 * (src/lib/atproto/rooms.svelte.ts). Someone whose record has not been
 * rewritten for a few minutes has gone. Nobody but members can read those
 * records, so to anyone else the floor is empty.
 */

import { nameOf as accountName } from '#lib/atproto/names.svelte.ts';
import type { RoomId } from '#lib/rooms.ts';
import { store } from './store.svelte.ts';
import { inkFor } from './text.ts';

/** Where a person is: in a room, or on the floor between them. */
export type Place = RoomId | 'floor';

export type Person = {
	/** Unique among the people shown. */
	key: string;
	name: string;
	place: Place;
	/** Which of the palette's inks their disc is: 1 to INKS (text.ts). */
	ink: number;
	you: boolean;
};

class Presence {
	/** Where this tab is. */
	place = $state<Place>('floor');

	/** Say this tab has moved. */
	go(place: Place) {
		this.place = place;
	}

	/**
	 * Everyone there is to show: the member using this tab first, then the
	 * members who have said lately where they are. Nobody, until the rooms
	 * are open to this person.
	 */
	get people(): Person[] {
		const me = store.me;
		if (!me) return [];
		const out: Person[] = [
			{ key: 'you', name: me.name, place: this.place, ink: inkFor(me.id), you: true }
		];
		for (const here of store.shared?.here ?? []) {
			// Their own presence is this tab's, or another of theirs that is a moment behind.
			if (here.did === me.id) continue;
			out.push({
				key: `did:${here.did}`,
				name: accountName(here.did),
				place: here.place,
				ink: inkFor(here.did),
				you: false
			});
		}
		return out;
	}

	/** The people in one place. */
	in(place: Place): Person[] {
		return this.people.filter((person) => person.place === place);
	}
}

export const presence = new Presence();

/** A person's name as shown: their own, or what stands in for one. */
export const nameOf = (person: Person) => person.name || (person.you ? 'You' : 'Someone');
