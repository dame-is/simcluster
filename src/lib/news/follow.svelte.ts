/**
 * Which rooms the member follows, counts only or has muted, and whether
 * Home draws its pulls at all (./follow.ts): what ./news.svelte.ts leaves
 * out of the counts, and what Home leaves out of its pulls
 * (src/lib/floor/Floor.svelte).
 *
 * It is kept in this browser for each account, so a reload knows it before
 * the account has been read, and in the person's account with their other
 * settings (`roomNews`, src/lib/settings), so every device they sign in on
 * agrees. Tabs of the same browser share it. What the account holds wins
 * over what this browser had: it is a choice, so the last one made stands.
 *
 * Like ./looked.svelte.ts it knows nothing of the account or the settings,
 * so the settings can hand it what the account holds, and it can hand them
 * what to send, without the two importing each other.
 */

import type { RoomId } from '#lib/rooms.ts';
import {
	FOLLOW_ALL,
	modeIn,
	pullsOn,
	pullsTo,
	readRoomNews,
	sameNews,
	withMode,
	withPulls,
	type NewsMode,
	type RoomNews
} from './follow.ts';

const KEY = 'simcluster:room-news';

function load(key: string): RoomNews | null {
	try {
		return readRoomNews(localStorage.getItem(key));
	} catch {
		return null;
	}
}

class Following {
	/** What has been chosen, as the record keeps it: null while nothing has been, so every room is followed. */
	chosen = $state.raw<RoomNews | null>(null);

	/** Whose it is: an account's DID, or null for nobody. */
	#did: string | null = null;
	#key: string | null = null;
	/** Hands the choices to the account, once the settings have said how (src/lib/settings). */
	#send: ((news: RoomNews) => void) | null = null;

	constructor() {
		if (typeof window === 'undefined') return;
		// Another tab chose, or heard from the account.
		window.addEventListener('storage', (event) => {
			if (!this.#key || event.key !== this.#key) return;
			const kept = readRoomNews(event.newValue);
			if (kept && !sameNews(kept, this.chosen)) this.chosen = kept;
		});
	}

	/** Whose it is now: an account's DID, or null for nobody, who has no news. */
	use(did: string | null) {
		if (did === this.#did) return;
		this.#did = did;
		this.#key = did ? `${KEY}:${did}` : null;
		this.chosen = this.#key ? load(this.#key) : null;
	}

	/** The account the choices are for, or null. */
	get whose(): string | null {
		return this.#did;
	}

	/** How a room says it has something new. */
	modeOf(room: RoomId): NewsMode {
		return modeIn(this.chosen, room);
	}

	/** Whether Home draws its pulls at all. */
	get pulls(): boolean {
		return pullsOn(this.chosen);
	}

	/** Whether Home points the way to a room with something new in it that is off the screen. */
	pullsTo(room: RoomId): boolean {
		return pullsTo(this.chosen, room);
	}

	/** Whether anything differs from the site's default: every room followed, and the pulls on. */
	get changed(): boolean {
		return !sameNews(this.chosen, FOLLOW_ALL);
	}

	setMode(room: RoomId, mode: NewsMode) {
		this.#change(withMode(this.chosen, room, mode));
	}

	setPulls(on: boolean) {
		this.#change(withPulls(this.chosen, on));
	}

	/** Every room followed again, and the pulls on. */
	reset() {
		this.#change(FOLLOW_ALL);
	}

	/** Where to send the choices: the settings say, when they start (src/lib/settings). */
	keepWith(send: (news: RoomNews) => void) {
		this.#send = send;
	}

	/** What the account holds, which wins over what this browser had. */
	take(news: RoomNews) {
		if (!this.#key || sameNews(news, this.chosen)) return;
		this.chosen = news;
		this.#save();
	}

	#change(news: RoomNews) {
		if (!this.#key || sameNews(news, this.chosen)) return;
		this.chosen = news;
		this.#save();
		this.#send?.(news);
	}

	#save() {
		if (!this.#key) return;
		try {
			localStorage.setItem(this.#key, JSON.stringify(this.chosen));
		} catch {
			// Still known for this visit.
		}
	}
}

export const following = new Following();
