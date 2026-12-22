/**
 * Code that is fetched only once it is wanted, for ./Fetched.svelte to draw:
 * whether it is here yet, and whether to say that it couldn't be.
 *
 * What someone has just pressed for is tried once. If it fails they are told,
 * and what they asked for is put away, so that it doesn't open by itself
 * later and pressing again tries again. What nobody has asked for yet is
 * tried again and again without a word (#lib/atproto/until-loaded.ts).
 */

import { untilLoaded } from '#lib/atproto/until-loaded.ts';

export class Fetched<T> {
	code = $state.raw<T | null>(null);
	/** Whether something was asked for that couldn't be fetched, and they have not yet put the note away. */
	failed = $state(false);
	#load: () => Promise<T>;

	constructor(load: () => Promise<T>) {
		this.#load = load;
	}

	/** Fetch it for someone who has just asked for something in it, which `putAway` puts away if it fails. */
	async ask(putAway: () => void) {
		if (this.code) return;
		this.failed = false;
		try {
			this.code = await this.#load();
		} catch (e) {
			console.warn('Loading', e);
			// It may have come another way meanwhile (`ahead`): then it is open.
			if (this.code) return;
			this.failed = true;
			putAway();
		}
	}

	/** Fetch it before it is asked for, for as long as it is `wanted`. */
	async ahead(wanted: () => boolean) {
		const code = await untilLoaded(this.#load, () => wanted() && !this.code);
		if (code) this.code = code;
	}
}
