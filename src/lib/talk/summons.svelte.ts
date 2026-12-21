/**
 * The calls waiting for the member using this browser (./summons.ts), and
 * which they have answered: by going to the channel they were called to,
 * or by putting the card away. Answered calls are kept in this browser, so a
 * card put away stays away when the page is opened again, or in another
 * tab; they are let go once they are older than any call that can still
 * come up.
 */

import { account } from '#lib/atproto/account.svelte.ts';
import { clock } from '#lib/data/clock.svelte.ts';
import { store } from '#lib/data/store.svelte.ts';
import type { ChannelId } from './channels.ts';
import { SUMMON_WINDOW, waitingCalls } from './summons.ts';

const KEY = 'simcluster:summons';

/** The calls answered here: each line's id, and when it was answered. */
function read(): Record<string, number> {
	try {
		const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}');
		return raw && typeof raw === 'object' ? (raw as Record<string, number>) : {};
	} catch {
		return {};
	}
}

class Summons {
	#answered = $state<Record<string, number>>({});
	#started = false;

	/** The calls waiting, oldest first: none until the rooms are open and the member's handle is known. */
	waiting = $derived.by(() => {
		const me = store.me;
		if (!me) return [];
		// The clock ticks every half minute, so a call can stand that much longer than SUMMON_WINDOW.
		return waitingCalls(
			store.db.messages,
			{ id: me.id, handle: account.handle },
			clock.now,
			new Set(Object.keys(this.#answered))
		);
	});

	/** Read what this browser has answered, and keep up with other tabs. */
	start() {
		if (this.#started || typeof window === 'undefined') return;
		this.#started = true;
		this.#answered = read();
		window.addEventListener('storage', (event) => {
			if (event.key === KEY) this.#answered = read();
		});
	}

	/** Answer the calls waiting in a channel, or every call waiting: they came, or they put the card away. */
	answer(channel?: ChannelId) {
		const ids = this.waiting
			.filter((line) => !channel || line.channel === channel)
			.map((line) => line.id);
		if (!ids.length) return;
		const now = Date.now();
		const kept = Object.entries({ ...read(), ...this.#answered }).filter(
			([, at]) => now - at < SUMMON_WINDOW * 2
		);
		const next = Object.fromEntries([...kept, ...ids.map((id) => [id, now] as const)]);
		this.#answered = next;
		try {
			localStorage.setItem(KEY, JSON.stringify(next));
		} catch {
			// Kept for this page only, then.
		}
	}
}

export const summons = new Summons();
