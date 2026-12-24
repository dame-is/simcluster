/**
 * Saying that a member is on the site, for someone who asked to be told of
 * everything in a room (docs/push.md, "Everything in a room"), for a digest,
 * or by Bluesky message of what is about them (docs/messages.md). Each waits
 * before it is sent, a quarter of an hour at the least, and this has it
 * dropped once they are here to see it. For anyone else nothing is said.
 *
 * It is said as they come, as they go, and every few minutes between, by
 * whichever browser they are in: whether they asked is kept in their account
 * (`roomMessages` and `roomPushes` in src/lib/settings/prefs.ts), since it may
 * be a phone that is told and a laptop they read on.
 */

import { untrack } from 'svelte';
import { settings } from '#lib/settings/settings.svelte.ts';
import { anyWaits } from './config.ts';
import { push } from './push.svelte.ts';

/** Within the quarter of an hour, and while the proof from the last time still has a minute left for as they go. */
export const BEAT_MS = 9 * 60_000;
/** Going to and fro between tabs says it no more often than this. */
export const LEAST_MS = 30_000;

export class Here {
	#on = false;
	#last = 0;
	#timer: ReturnType<typeof setInterval> | undefined;

	/** From an effect in the layout: whether it is wanted follows what they have chosen, here or elsewhere. */
	follow(member: boolean) {
		const device = member && push.mine && anyWaits(push.kinds);
		// Turned on here, or turned off on another device while this one still has it.
		if (device && settings.sync === 'synced' && !settings.roomPushes) {
			settings.set({ roomPushes: true });
		}
		const on = member && (device || settings.roomMessages || settings.roomPushes);
		untrack(() => this.keep(on));
	}

	keep(on: boolean) {
		if (on === this.#on) return;
		this.#on = on;
		clearInterval(this.#timer);
		document.removeEventListener('visibilitychange', this.#say);
		if (!on) return;
		document.addEventListener('visibilitychange', this.#say);
		this.#timer = setInterval(() => {
			if (document.visibilityState !== 'hidden') this.#say();
		}, BEAT_MS);
		if (document.visibilityState !== 'hidden') this.#say();
	}

	#say = () => {
		const now = Date.now();
		if (now - this.#last < LEAST_MS) return;
		this.#last = now;
		void push.sayHere();
	};
}

export const here = new Here();
