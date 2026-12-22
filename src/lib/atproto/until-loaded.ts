/**
 * Fetching code that is loaded on demand, again and again until it arrives.
 * The rooms, the spaces that open in a room of their own, the settings and
 * what the layout draws for someone signed in all wait on code that is
 * fetched only then, and one dropped request should not leave them waiting
 * for the rest of the visit. Code that someone has just asked for by pressing
 * something is not fetched like this: src/lib/ui/Unloaded.svelte says it
 * couldn't be.
 *
 * Pure but for its timer, so it can be tested.
 */

/** How long after the first failure it is tried again. The wait doubles from there, up to MOST_MS. */
const FIRST_MS = 5_000;
const MOST_MS = 60_000;

/**
 * What `load` gives, once it does, or null when it is not `wanted` any more.
 * `wanted` has to turn false for good when someone signs out, even if they
 * sign straight back in: that starts a wait of its own, and both would open
 * what was being waited for. `failed` hears of each failure while it is
 * still wanted.
 */
export async function untilLoaded<T>(
	load: () => Promise<T>,
	wanted: () => boolean,
	failed?: () => void
): Promise<T | null> {
	for (let wait = FIRST_MS; wanted(); wait = Math.min(wait * 2, MOST_MS)) {
		try {
			const loaded = await load();
			return wanted() ? loaded : null;
		} catch (e) {
			if (!wanted()) return null;
			console.warn('Loading', e);
			failed?.();
		}
		await new Promise((resolve) => setTimeout(resolve, wait));
	}
	return null;
}
