/**
 * When the person in this browser last looked in each room, and so what is
 * new in each since (./news.ts, ./news.svelte.ts).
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
 * chat's count in another. It is also kept in the person's account, with
 * their other settings (`roomsLooked`, src/lib/settings), so that someone
 * who read the chat on their phone does not find it new on their laptop.
 * Looking does not write to the account each time a room is marked: what
 * has changed is sent on leaving a room, when the tab is put away, and every
 * few minutes while a room stays open. A tab closed before that is sent
 * catches the account up the next time the site is opened in that browser.
 *
 * A room never looked in counts from when keeping track began for that
 * account (`since`), the earliest any of their devices began, not from the
 * start of the rooms: there is no telling when the person last looked before
 * then, and a first visit marked "214 new" everywhere would say nothing.
 *
 * It knows nothing of the rooms or the account itself, so that the settings
 * can hand it what the account holds, and it can hand them what to send,
 * without the two importing each other.
 */

import type { RoomId } from '#lib/rooms.ts';
import {
	keptOf,
	looksFrom,
	NEWSY,
	NOTHING,
	readKept,
	together,
	type Kept,
	type Looks
} from './news.ts';

const KEY = 'simcluster:rooms-looked';

/** How long a room can stay open before what has been looked at is sent to the account anyway. */
const SEND_EVERY_MS = 3 * 60_000;

function load(key: string): Kept {
	try {
		return readKept(localStorage.getItem(key));
	} catch {
		return NOTHING;
	}
}

class Looked {
	/** When keeping track began for the person: 0 for nobody. */
	since = $state(0);
	/** When each room was last looked at. */
	rooms = $state.raw<Kept['rooms']>({});
	/** Whether this tab is being looked at: a room open in a hidden tab is not being read. */
	visible = $state(true);

	/** Where it is kept for the person now, or null for nobody. */
	#key: string | null = null;
	/** Hands what has been looked at to the account, once the settings have said how (src/lib/settings). */
	#send: ((looks: Looks) => void) | null = null;
	/** Counts the rooms marked here, and how many of those marks the account has been sent. */
	#marks = 0;
	#sentMarks = 0;
	#sentAt = 0;

	constructor() {
		if (typeof window === 'undefined') return;
		this.visible = document.visibilityState !== 'hidden';
		document.addEventListener('visibilitychange', () => {
			this.visible = document.visibilityState !== 'hidden';
		});
		// Another tab looked in a room, or heard from the account.
		window.addEventListener('storage', (event) => {
			if (this.#key && event.key === this.#key) this.#merge(load(this.#key));
		});
	}

	/** Whose it is now: an account's DID, or null for nobody, who has no news. */
	use(did: string | null) {
		const key = did ? `${KEY}:${did}` : null;
		if (key === this.#key) return;
		this.#key = key;
		this.#marks = this.#sentMarks = 0;
		// A room opened straight after signing in is not sent at once.
		this.#sentAt = Date.now();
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

	/** The room has been looked at, up to `at`. A room that never has anything new is not kept. */
	mark(room: RoomId, at: number) {
		if (!this.#key || !NEWSY.includes(room)) return;
		if (!Number.isFinite(at) || at <= (this.rooms[room] ?? 0)) return;
		this.rooms = { ...this.rooms, [room]: at };
		this.#marks++;
		this.#save();
		if (Date.now() - this.#sentAt >= SEND_EVERY_MS) this.flush();
	}

	/**
	 * Send the account whatever has been looked at here since it was last
	 * sent, if anything has: the layout does on leaving a room, and when the
	 * tab is put away (src/routes/+layout.svelte).
	 */
	flush() {
		if (!this.#key || !this.#send || this.#marks === this.#sentMarks) return;
		this.#sentMarks = this.#marks;
		this.#sentAt = Date.now();
		this.#send(this.looks());
	}

	/** Where to send what has been looked at: the settings say, when they start (src/lib/settings). */
	keepWith(send: (looks: Looks) => void) {
		this.#send = send;
	}

	/** What the account holds: it is put together with what this browser has, and neither undoes the other. */
	take(looks: Looks) {
		if (!this.#key) return;
		const kept = keptOf(looks);
		const earlier = kept.since > 0 && kept.since < this.since;
		if (!earlier && !this.#behind(kept)) return;
		this.#merge(kept);
		this.#save();
	}

	/** Everything this browser has, as the account keeps it. */
	looks(): Looks {
		return looksFrom(this.kept());
	}

	/** Everything this browser has. */
	kept(): Kept {
		return { since: this.since, rooms: this.rooms };
	}

	/** Whether `kept` has a room looked at later than here, or one not looked at here at all. */
	#behind(kept: Kept): boolean {
		return (Object.entries(kept.rooms) as [RoomId, number][]).some(
			([room, at]) => at > (this.rooms[room] ?? 0)
		);
	}

	#merge(kept: Kept) {
		const both = together(this.kept(), kept);
		if (both.since !== this.since) this.since = both.since;
		if (this.#behind(both)) this.rooms = both.rooms;
	}

	/** Write it down, with whatever another tab wrote since: neither undoes the other's looking. */
	#save() {
		if (!this.#key) return;
		try {
			const both = together(load(this.#key), this.kept());
			localStorage.setItem(this.#key, JSON.stringify(both));
		} catch {
			// Still known for this visit.
		}
	}
}

export const looked = new Looked();
