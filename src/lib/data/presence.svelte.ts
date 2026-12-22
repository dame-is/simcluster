/**
 * Who is where.
 *
 * Each member's tab keeps a presence record in the rooms space saying which
 * room they are in, rewritten every minute and a half while the tab is open
 * (src/lib/atproto/rooms.svelte.ts). Someone whose record has not been
 * rewritten for a few minutes has gone. Nobody but members can read those
 * records, so to anyone else the floor is empty.
 *
 * A member can hide where they are (src/lib/settings): then their tabs write
 * no record and take back the one there was, so the others do not see
 * them at all. They still see themselves, marked as hidden.
 *
 * A member's status, an emoji and a few words (src/lib/data/status.ts),
 * rides in the same record, so it is seen wherever they are, and hidden
 * with them.
 *
 * Someone whose tab is open but out of sight, behind another tab or with
 * its window put away, is still shown for an hour, as looking elsewhere
 * (`away`): they are the ones a poke is for (src/lib/poke). The record says
 * too whether they take pokes.
 */

import { faceFor } from '#lib/atproto/faces.svelte.ts';
import { nameOf as accountName } from '#lib/atproto/names.svelte.ts';
import { settings } from '#lib/settings/settings.svelte.ts';
import type { RoomId } from '#lib/rooms.ts';
import type { Status } from './status.ts';
import { store } from './store.svelte.ts';
import { inkFor } from './text.ts';

/** Where a person is: in a room, or on the floor between them. */
export type Place = RoomId | 'floor';

export type Person = {
	/** Unique among the people shown. */
	key: string;
	did: string;
	name: string;
	/** Their picture, small, when one is known (src/lib/atproto/faces.svelte.ts). */
	avatar?: string;
	place: Place;
	/** Which of the palette's inks their disc is: 1 to INKS (text.ts). */
	ink: number;
	you: boolean;
	/** Set for you when you have hidden where you are: only you see your disc. */
	hidden?: boolean;
	/** What they say they are up to, while it stands. */
	status: Status | null;
	/**
	 * Since when they have had the site open without looking at it, in
	 * milliseconds, or null while they are looking. Never set for you: this
	 * tab is being looked at.
	 */
	away: number | null;
	/** Whether they can be poked: false for someone who has asked not to be. */
	pokes: boolean;
};

class Presence {
	/** Where this tab is. */
	place = $state<Place>('floor');

	go(place: Place) {
		this.place = place;
	}

	/**
	 * Whether it is known yet who is around. Until it is, `people` holds
	 * only whoever has been found so far, so whatever shows how many there
	 * are, or that a room is empty, says it is still looking instead.
	 */
	get known(): boolean {
		return store.shared?.looked ?? false;
	}

	/**
	 * The member using this tab first, then the members who have said lately
	 * where they are. Nobody, until the rooms are open to this person.
	 */
	get people(): Person[] {
		const me = store.me;
		if (!me) return [];
		const out: Person[] = [
			{
				key: 'you',
				did: me.id,
				name: me.name,
				avatar: faceFor(me.id)?.avatar,
				place: this.place,
				ink: inkFor(me.id),
				you: true,
				hidden: settings.hidden,
				status: settings.liveStatus,
				away: null,
				pokes: settings.pokes
			}
		];
		for (const here of store.shared?.here ?? []) {
			// Their own presence is this tab's, or another of theirs that is a moment behind.
			if (here.did === me.id) continue;
			out.push({
				key: `did:${here.did}`,
				did: here.did,
				name: accountName(here.did),
				avatar: faceFor(here.did)?.avatar,
				place: here.place,
				ink: inkFor(here.did),
				you: false,
				status: here.status,
				away: here.away,
				pokes: here.pokes
			});
		}
		return out;
	}

	in(place: Place): Person[] {
		return this.people.filter((person) => person.place === place);
	}
}

export const presence = new Presence();

/** A person's name as shown: their own, or what stands in for one. */
export const nameOf = (person: Person) => person.name || (person.you ? 'You' : 'Someone');
