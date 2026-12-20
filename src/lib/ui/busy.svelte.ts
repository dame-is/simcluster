/**
 * What the page is waiting for, counted. Whatever shows a stand-in for
 * something that has not arrived holds this while it does
 * (src/lib/ui/Skeleton.svelte), and the mark in the site's bar waits for as
 * long as anything is held (src/lib/ui/Header.svelte). So a page never has
 * to tell the bar that it is busy: showing bones is saying so.
 */

class Busy {
	// The count is kept apart from what the page reads, so that holding from inside an
	// effect never makes that effect depend on what it has just written.
	#held = 0;
	#any = $state(false);

	/** Whether anything is being waited for. */
	get any(): boolean {
		return this.#any;
	}

	/** Say something is being waited for. Returns what says it has come. */
	hold(): () => void {
		let held = true;
		this.#held++;
		this.#any = true;
		return () => {
			if (!held) return;
			held = false;
			this.#held--;
			this.#any = this.#held > 0;
		};
	}
}

export const busy = new Busy();
