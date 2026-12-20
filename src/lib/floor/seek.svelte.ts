/**
 * Going to where someone is, from the minimap or the overview: into the room
 * they are in, or to Home when they are between rooms. Whoever was looked for
 * is remembered for a moment, so the page that opens can point them out.
 * Home picks them, as pressing their disc does (Floor.svelte), and a room's
 * page rings their disc among the people here (src/lib/ui/RoomShell.svelte).
 */

import type { Place } from '#lib/data/presence.svelte.ts';
import { roomById, type RoomId } from '#lib/rooms.ts';

/** How long someone stays looked for, in milliseconds: long enough for the page to open and point them out. */
const LINGER = 3200;

/** The address of a place: its room's page, or Home for the halls. */
export const pathOf = (place: Place): '/' | `/${RoomId}` => roomById(place)?.path ?? '/';

class Seek {
	/** The DID of whoever is being looked for, or null. */
	did = $state<string | null>(null);
	#timer: ReturnType<typeof setTimeout> | undefined;

	/** Look for someone: called as the link to where they are is pressed. */
	find(did: string) {
		clearTimeout(this.#timer);
		this.did = did;
		this.#timer = setTimeout(() => (this.did = null), LINGER);
	}

	/** They have been pointed out, so nothing need look for them any more. */
	found() {
		clearTimeout(this.#timer);
		this.did = null;
	}
}

export const seek = new Seek();
