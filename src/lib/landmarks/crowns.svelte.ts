import { SvelteMap } from 'svelte/reactivity';
import { follow, loadTopChicken } from './live.ts';
import { chickens, records, type Chicken } from './topChicken.ts';

/**
 * Each account's Top Chicken crowns, for the Directory's cards and pages.
 * Read once a visit, the first time a card asks (the room's own file and
 * live top-up, so the count agrees with the Top Chicken room).
 */
export const crowns = new SvelteMap<string, Chicken>();
let reigningDid = $state<string | null>(null);
let recordDid = $state<string | null>(null);
let started = false;

function start() {
	if (started) return;
	started = true;
	follow(
		loadTopChicken(),
		(file) => {
			for (const chicken of chickens(file.crowns)) crowns.set(chicken.did, chicken);
			reigningDid = file.crowns.at(-1)?.did ?? null;
			recordDid = records(file.crowns).at(-1)?.did ?? null;
		},
		() => (started = false)
	);
}

/** An account's crowns, once they are read (undefined before, and for anyone never crowned). */
export function crownsOf(did: string): Chicken | undefined {
	start();
	return crowns.get(did);
}

/** Whether an account holds the latest crown: the Top Chicken until the next is announced. */
export function reigns(did: string): boolean {
	start();
	return reigningDid === did;
}

/** Whether an account's best crown is the all-time record. */
export function holdsRecord(did: string): boolean {
	start();
	return recordDid === did;
}
