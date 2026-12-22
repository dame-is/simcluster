/**
 * The pokes waiting for the member using this browser (./poke.ts), which of
 * them they have answered, and the poking of others.
 *
 * A poke is answered by poking back, by going to whoever sent it, or by
 * putting its card away (./Poked.svelte). What was answered is kept in this
 * browser, as the calls to a channel are (src/lib/talk/summons.svelte.ts),
 * so a card put away stays away in the browser's other tabs and when the
 * page is opened again; another device shows it until it is answered there
 * or its hour is up.
 *
 * Someone who has turned pokes off (src/lib/settings) is told of none.
 */

import { clock } from '#lib/data/clock.svelte.ts';
import type { Person } from '#lib/data/presence.svelte.ts';
import { store } from '#lib/data/store.svelte.ts';
import { settings } from '#lib/settings/settings.svelte.ts';
import { answer, restsUntil, waitingPokes, type Knock } from './poke.ts';

const KEY = 'simcluster:pokes';

/** The pokes answered here: by poker, the time of the newest one answered. */
function read(): Record<string, number> {
	try {
		const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as unknown;
		if (!raw || typeof raw !== 'object') return {};
		return Object.fromEntries(
			Object.entries(raw).filter(([, at]) => typeof at === 'number' && Number.isFinite(at))
		) as Record<string, number>;
	} catch {
		return {};
	}
}

/** Whether the member can poke someone: they can, they did a moment ago, or the person takes none. */
export type CanPoke = 'yes' | 'resting' | 'no';

class Pokes {
	#answered = $state<Record<string, number>>({});
	#started = false;

	/** The pokes waiting, oldest first: none until the rooms are open, and none for someone who takes none. */
	waiting = $derived.by((): Knock[] => {
		const me = store.me;
		if (!me || !settings.pokes) return [];
		return waitingPokes(store.db.pokes, me.id, clock.now, this.#answered);
	});

	/** Read what this browser has answered, and keep up with its other tabs. */
	start() {
		if (this.#started || typeof window === 'undefined') return;
		this.#started = true;
		this.#answered = read();
		window.addEventListener('storage', (event) => {
			if (event.key === KEY) this.#answered = read();
		});
	}

	/** Answer everything waiting from one person, or from everyone: they poked back, went there, or put the card away. */
	answer(by?: string) {
		const me = store.me;
		if (!me) return;
		const from = this.waiting.map((knock) => knock.by).filter((did) => !by || did === by);
		if (!from.length) return;
		let next = { ...read(), ...this.#answered };
		for (const did of from) next = answer(next, store.db.pokes, me.id, did, Date.now());
		this.#answered = next;
		try {
			localStorage.setItem(KEY, JSON.stringify(next));
		} catch {
			// Kept for this page only, then.
		}
	}

	/**
	 * Whether the member can poke this person: not themselves, not someone who
	 * has asked not to be poked, and not again within POKE_REST of the last
	 * time.
	 */
	can(person: Person): CanPoke {
		const me = store.me;
		if (!me || person.you || !person.pokes) return 'no';
		return restsUntil(store.db.pokes, me.id, person.did) > clock.now ? 'resting' : 'yes';
	}

	/** Poke someone. False when it wasn't sent: the rooms are shut, or they were poked a moment ago. */
	send(did: string): boolean {
		return store.poke(did) !== null;
	}
}

export const pokes = new Pokes();
