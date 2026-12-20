/**
 * Who is where.
 *
 * Each open tab says which room it is in, a few times a minute, on a
 * BroadcastChannel; every tab keeps what it has heard lately. That is real
 * presence, but only among one browser's tabs, which is as far as a site
 * with no server can see. A shared presence service slots in here: publish
 * `announce`, feed what comes back into `heard`.
 *
 * So the floor can be seen with people on it, there is also a sample cast:
 * six invented members who wander between rooms. They are marked as samples
 * wherever they are named, they never write anything, and one switch
 * (`presence.samples`) turns them off.
 */

import { SvelteMap } from 'svelte/reactivity';
import { ROOMS, type RoomId } from '#lib/rooms.ts';
import { store } from './store.svelte.ts';
import { inkFor } from './text.ts';

/** Where a person is: in a room, or on the floor between them. */
export type Place = RoomId | 'floor';

export type Person = {
	/** Unique among the people shown. */
	key: string;
	name: string;
	place: Place;
	/** The colour of their disc. */
	/** Which of the palette's inks their disc is: 1 to INKS (text.ts). */
	ink: number;
	you: boolean;
	sample: boolean;
};

type Heard = { tab: string; id: string; name: string; place: Place; at: number };

const SAMPLES_KEY = 'simcluster:samples';
const BEAT = 8_000;
const STALE = BEAT * 2.5;

const SAMPLE_NAMES = ['moss', 'quill', 'vesper', 'ohm', 'tansy', 'bix'];
const PLACES: Place[] = ['floor', ...ROOMS.map((room) => room.id)];

const hasWindow = typeof window !== 'undefined';

class Presence {
	/** Where this tab is. */
	place = $state<Place>('floor');
	/** Whether the sample cast is shown. */
	samples = $state(readSamples());

	#tab = Math.random().toString(36).slice(2);
	#heard = new SvelteMap<string, Heard>();
	#cast = $state<Place[]>(['chat', 'chat', 'forum', 'lab', 'arcade', 'floor']);
	#channel: BroadcastChannel | null = null;

	constructor() {
		if (!hasWindow) return;
		if (typeof BroadcastChannel !== 'undefined') {
			this.#channel = new BroadcastChannel('simcluster:presence');
			this.#channel.onmessage = (event: MessageEvent<Heard | { tab: string; gone: true }>) => {
				const said = event.data;
				if ('gone' in said) this.#heard.delete(said.tab);
				else this.#heard.set(said.tab, { ...said, at: Date.now() });
			};
		}
		setInterval(() => {
			this.#announce();
			const now = Date.now();
			for (const [tab, said] of this.#heard) if (now - said.at > STALE) this.#heard.delete(tab);
		}, BEAT);
		// One sample member moves every so often, so the floor is not a still picture.
		setInterval(() => {
			const who = Math.floor(Math.random() * this.#cast.length);
			this.#cast[who] = PLACES[Math.floor(Math.random() * PLACES.length)];
		}, 14_000);
		window.addEventListener('pagehide', () =>
			this.#channel?.postMessage({ tab: this.#tab, gone: true })
		);
		this.#announce();
	}

	#announce() {
		const me = store.me;
		this.#channel?.postMessage({
			tab: this.#tab,
			id: me?.id ?? `guest:${this.#tab}`,
			name: me?.name ?? '',
			place: this.place,
			at: Date.now()
		} satisfies Heard);
	}

	/** Say this tab has moved. */
	go(place: Place) {
		if (place === this.place) return;
		this.place = place;
		this.#announce();
	}

	/** Tell the other tabs about a new name straight away. */
	renamed() {
		this.#announce();
	}

	setSamples(on: boolean) {
		this.samples = on;
		try {
			localStorage.setItem(SAMPLES_KEY, on ? '1' : '0');
		} catch {
			// The choice just won't be remembered.
		}
	}

	/** Everyone there is to show: this tab first, then the person's other tabs, then the samples. */
	get people(): Person[] {
		const me = store.me;
		const out: Person[] = [
			{
				key: 'you',
				name: me?.name ?? '',
				place: this.place,
				ink: inkFor(me?.id ?? this.#tab),
				you: true,
				sample: false
			}
		];
		const seen = new Set<string>();
		for (const said of this.#heard.values()) {
			// The same person in the same place twice is one person there.
			const key = `${said.id}@${said.place}`;
			if (seen.has(key) || (said.id === me?.id && said.place === this.place)) continue;
			seen.add(key);
			out.push({
				key: `tab:${said.tab}`,
				name: said.name,
				place: said.place,
				ink: inkFor(said.id),
				you: said.id === me?.id,
				sample: false
			});
		}
		if (this.samples) {
			this.#cast.forEach((place, i) => {
				out.push({
					key: `sample:${i}`,
					name: SAMPLE_NAMES[i],
					place,
					ink: inkFor(SAMPLE_NAMES[i]),
					you: false,
					sample: true
				});
			});
		}
		return out;
	}

	/** The people in one place. */
	in(place: Place): Person[] {
		return this.people.filter((person) => person.place === place);
	}
}

function readSamples(): boolean {
	try {
		return typeof localStorage === 'undefined' || localStorage.getItem(SAMPLES_KEY) !== '0';
	} catch {
		return true;
	}
}

export const presence = new Presence();

/** A person's name as shown: their own, or what stands in for one. */
export const nameOf = (person: Person) => person.name || (person.you ? 'You' : 'Someone');
