/**
 * How far the person in this browser has got with the tour (./steps.ts):
 * the rooms they have gone into, the things they have done, and whether
 * they have put the tour away.
 *
 * It is kept in this browser for each account, and in the person's account
 * with their other settings (`tour`, src/lib/settings), so a phone and a
 * laptop agree on it. Everything in it only moves forward, so neither ever
 * undoes the other: a room gone into on the phone stays ticked off on the
 * laptop. Putting the tour away and bringing it back are dates, and the
 * later of the two decides. Once everything on it is done the tour puts
 * itself away in the same way, and stays on the screen for a moment first
 * (`leaving`, which ./TourNote.svelte starts and ends).
 *
 * The layout says when a room has been gone into and when the rooms show a
 * thing done (src/routes/+layout.svelte). Something ticked off in front of
 * the person, rather than found out from what the rooms or the account
 * already held, is `ticked`, for a moment's notice of it (./TourNote.svelte).
 * So is something optional done on this device (`doneHere`), which is not
 * kept here: the device itself says how it stands (`extras` in
 * ./guide.svelte.ts).
 *
 * Like src/lib/news/looked.svelte.ts it knows nothing of the account or the
 * settings, so the settings can hand it what the account holds, and it can
 * hand them what to send, without the two importing each other.
 */

import type { RoomId } from '#lib/rooms.ts';
import {
	joinTours,
	NO_TOUR,
	readTour,
	type ExtraId,
	type TaskId,
	type TourRecord
} from './steps.ts';

const KEY = 'simcluster:tour';

/** Something just ticked off: a room, a thing or something optional, and when, so the same one twice is still news. */
export type Ticked = { kind: 'room' | 'task' | 'extra'; id: string; at: number };

function load(key: string): TourRecord {
	try {
		return readTour(localStorage.getItem(key));
	} catch {
		return NO_TOUR;
	}
}

class Tour {
	/** How far the person has got, as kept. */
	record = $state.raw<TourRecord>(NO_TOUR);
	/** The last thing ticked off in front of the person, in this tab. */
	ticked = $state.raw<Ticked | null>(null);
	/** Set when the tour should open of itself, as it does once the welcome is over (src/lib/ui/Arrival.svelte). */
	asked = $state(false);
	/** Whether the tour is open in this tab, where it says for itself what has been ticked off. */
	open = $state(false);
	/** Whether the tour, all done and put away, is still on the screen for a last moment. */
	leaving = $state(false);

	/** Whose it is: an account's DID, or null for nobody. */
	#did: string | null = null;
	#key: string | null = null;
	/** Hands the record to the account, once the settings have said how (src/lib/settings). */
	#send: ((record: TourRecord) => void) | null = null;

	constructor() {
		if (typeof window === 'undefined') return;
		// Another tab ticked something off, or heard from the account.
		window.addEventListener('storage', (event) => {
			if (this.#key && event.key === this.#key) this.#merge(load(this.#key));
		});
	}

	/** Whose it is now: an account's DID, or null for nobody. */
	use(did: string | null) {
		if (did === this.#did) return;
		this.#did = did;
		this.#key = did ? `${KEY}:${did}` : null;
		this.ticked = null;
		this.asked = false;
		this.leaving = false;
		this.record = this.#key ? load(this.#key) : NO_TOUR;
	}

	/** The account the record is for, or null. */
	get whose(): string | null {
		return this.#did;
	}

	/**
	 * `whose` has gone into a room. `quietly` when it was shown as gone into
	 * already (src/lib/news has it as looked at), so there is no news in it.
	 */
	visit(room: RoomId, whose: string, quietly = false) {
		if (whose !== this.#did || this.record.rooms.includes(room)) return;
		this.#change({ rooms: [room], tasks: [] });
		if (!quietly) this.ticked = { kind: 'room', id: room, at: Date.now() };
	}

	/** `whose` has done a thing on the list. `quietly` when it was already done before this visit. */
	done(task: TaskId, whose: string, quietly = false) {
		if (whose !== this.#did || this.record.tasks.includes(task)) return;
		this.#change({ rooms: [], tasks: [task] });
		if (!quietly) this.ticked = { kind: 'task', id: task, at: Date.now() };
	}

	/** Something optional has been done on this device, in front of the person. Nothing is kept of it. */
	doneHere(extra: ExtraId) {
		if (this.#did) this.ticked = { kind: 'extra', id: extra, at: Date.now() };
	}

	/** The tour has been shown to the person, the first time. */
	greet() {
		if (!this.#did || this.record.greeted) return;
		this.#change({ rooms: [], tasks: [], greeted: new Date().toISOString() });
	}

	putAway() {
		if (!this.#did) return;
		this.asked = false;
		this.leaving = false;
		this.#change({ rooms: [], tasks: [], putAway: new Date().toISOString() });
	}

	/**
	 * It is all done: put away at once, so that it is even if the tab closes
	 * now, and left on the screen until `left`.
	 */
	finish() {
		if (!this.#did) return;
		this.putAway();
		this.leaving = true;
	}

	/** The last moment is over. */
	left() {
		this.leaving = false;
	}

	bringBack() {
		if (!this.#did) return;
		this.leaving = false;
		this.#change({ rooms: [], tasks: [], broughtBack: new Date().toISOString() });
	}

	/** Ask for the tour to open, from wherever its button is. */
	ask() {
		if (this.#did) this.asked = true;
	}

	/** Where to send the record: the settings say, when they start (src/lib/settings). */
	keepWith(send: (record: TourRecord) => void) {
		this.#send = send;
	}

	/** What the account holds: put together with what this browser has, and neither undoes the other. */
	take(record: TourRecord) {
		if (!this.#key) return;
		this.#merge(record);
		this.#save();
	}

	#change(part: TourRecord) {
		if (!this.#key) return;
		this.record = joinTours(this.record, part)!;
		this.#save();
		this.#send?.(this.record);
	}

	#merge(other: TourRecord) {
		const both = joinTours(this.record, other)!;
		if (JSON.stringify(both) !== JSON.stringify(this.record)) this.record = both;
	}

	/** Write it down, with whatever another tab wrote since. */
	#save() {
		if (!this.#key) return;
		try {
			const both = joinTours(load(this.#key), this.record)!;
			localStorage.setItem(this.#key, JSON.stringify(both));
		} catch {
			// Still known for this visit.
		}
	}
}

export const tour = new Tour();
