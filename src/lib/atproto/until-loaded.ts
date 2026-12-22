/**
 * Fetching code that is loaded on demand, again and again until it arrives,
 * so that one dropped request does not leave the rooms or the settings
 * waiting for the rest of the visit. Code that someone has just asked for by
 * pressing something is not fetched like this: src/lib/ui/Unloaded.svelte
 * says it couldn't be.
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
