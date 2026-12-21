/**
 * When the member in this browser last looked in each room, and so what is
 * new in each since (./news.ts).
 *
 * A room is looked at while its page is open and the tab is being looked
 * at: the layout marks it then, and again whenever something comes into it
 * or the clock ticks, and once more on leaving (src/routes/+layout.svelte).
 * It is marked up to the latest thing in the room, if that is dated a little
 * later than the clock says, so a line written by a clock that runs fast is
 * not new again once it has been seen (./news.ts).
 *
 * It is kept in this browser for each account, and only moves forward. Tabs
 * of the same browser share it, so looking in the chat in one tab clears the
 * chat's count in another. It is not in the person's account, so another
 * device keeps its own: someone who read the chat on their phone still sees
 * it marked new on their laptop.
 *
 * A room this browser has never seen looked in counts from when this browser
 * began keeping track for that account (`since`), not from the start of the
 * rooms: there is no telling when the person last looked before then, and a
 * first visit marked "214 new" everywhere would say nothing.
 */

import { clock } from '#lib/data/clock.svelte.ts';
import { store } from '#lib/data/store.svelte.ts';
import { rainshare } from '#lib/rainshare/rainshare.svelte.ts';
import type { RoomId } from '#lib/rooms.ts';
import { newsOf, NOTHING, readKept, together, type Kept, type News } from './news.ts';

const KEY = 'simcluster:rooms-looked';

function load(key: string): Kept {
	try {
		return readKept(localStorage.getItem(key));
	} catch {
		return NOTHING;
	}
}

class Looked {
	/** When this browser began keeping track for the member: 0 for nobody. */
	since = $state(0);
	/** When each room was last looked at. */
	rooms = $state.raw<Kept['rooms']>({});
	/** Whether this tab is being looked at: a room open in a hidden tab is not being read. */
	visible = $state(true);

	/** Where it is kept for the member now, or null for nobody. */
	#key: string | null = null;

	constructor() {
		if (typeof window === 'undefined') return;
		this.visible = document.visibilityState !== 'hidden';
		document.addEventListener('visibilitychange', () => {
			this.visible = document.visibilityState !== 'hidden';
		});
		// Another tab looked in a room.
		window.addEventListener('storage', (event) => {
			if (this.#key && event.key === this.#key) this.#take(load(this.#key));
		});
	}

	/** Whose it is now: a member's DID, or null for nobody, who has no news. */
	use(did: string | null) {
		const key = did ? `${KEY}:${did}` : null;
		if (key === this.#key) return;
		this.#key = key;
		if (!key) {
			this.since = 0;
			this.rooms = {};
			return;
		}
		const kept = load(key);
		this.since = kept.since;
		this.rooms = kept.rooms;
		if (!kept.since) {
			this.since = Date.now();
			this.#save();
		}
	}

	/** When a room was last looked at, or when keeping track began if it never has been: 0 for nobody. */
	at(room: RoomId): number {
		return this.since ? Math.max(this.since, this.rooms[room] ?? 0) : 0;
	}

	/** The room has been looked at, up to `at`. */
	mark(room: RoomId, at: number) {
		if (!this.#key || !Number.isFinite(at) || at <= (this.rooms[room] ?? 0)) return;
		this.rooms = { ...this.rooms, [room]: at };
		this.#save();
	}

	/**
	 * How many new things each room holds for the member: nothing until the
	 * rooms have been read once, so a count does not climb as they open.
	 */
	counts = $derived.by((): News => {
		const me = store.me;
		const status = store.shared?.status;
		if (!me || !this.since || (status !== 'live' && status !== 'error')) return {};
		const board = rainshare.space;
		const asks = board && board.status === 'live' ? board.asks : null;
		return newsOf(store.db, me.id, (room) => this.at(room), { now: clock.now, asks });
	});

	#take(kept: Kept) {
		const both = together({ since: this.since, rooms: this.rooms }, kept);
		this.since = both.since;
		this.rooms = both.rooms;
	}

	/** Write it down, with whatever another tab wrote since: neither undoes the other's looking. */
	#save() {
		if (!this.#key) return;
		try {
			const both = together(load(this.#key), { since: this.since, rooms: this.rooms });
			localStorage.setItem(this.#key, JSON.stringify(both));
		} catch {
			// Still known for this visit.
		}
	}
}

export const looked = new Looked();
