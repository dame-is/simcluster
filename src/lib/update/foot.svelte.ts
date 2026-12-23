/**
 * The foot of the window has room for one line (src/lib/ui/FootLine.svelte).
 * One about something the person has just asked for takes it, and the offer of
 * a new version waits.
 */
class Foot {
	#held = 0;
	#taken = $state(false);

	get taken(): boolean {
		return this.#taken;
	}

	/** Take the foot of the window. Returns what gives it back. */
	take(): () => void {
		this.#held++;
		this.#taken = true;
		return () => {
			this.#held--;
			this.#taken = this.#held > 0;
		};
	}
}

export const foot = new Foot();
