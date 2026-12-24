/*
 * Getting the map's ground (ground.ts) for a small map, without holding the
 * page up for it. Working it out lays every account of the Map out again and
 * draws each community's territory, which takes a quarter of a second on a
 * fast computer and a second or more on a slow phone. Until 24 December 2026
 * the page did that itself, just after the Directory's list first showed, and
 * could not answer a press or a scroll while it did.
 *
 * Now a worker does it (ground.worker.ts): the page hands it the graph and
 * the communities and carries on, and the small map is drawn when the ground
 * comes back. Where there is no worker to ask, where it fails, and where it
 * has not answered in a long while, the page works the ground out itself as
 * it did before, so the small map is never left undrawn.
 *
 * The worker is started as soon as the ground is asked for and handed its
 * job the moment the graph has been read, so it works while the list is
 * drawn and not after. The Directory's pages ask as they open for that
 * reason. Asked for late, the ground still comes, only later.
 *
 * This file is the asking (`away`), with what starts the worker handed in,
 * so it can be tested with something standing in for one. `loadGround` in
 * load.ts is what the small maps call.
 */

import type { CommunityLevel } from '#lib/map/networkCommunities.ts';
import type { GraphSample } from '#lib/map/networkGraph.ts';
import type { Ground } from './ground.ts';

/** What the worker is handed: the graph, and the communities the Directory places its accounts in. */
export type Job = { sample: GraphSample; levels: readonly CommunityLevel[] };

/** A worker, as far as asking it goes. */
export type Hand = { send(job: Job): void; stop(): void };

/**
 * What starts a worker. It is handed what to call with the worker's answer
 * and what to call if the worker fails, and gives back the worker, or null
 * where there is none to be had.
 */
export type Start = (heard: (ground: Ground | null) => void, failed: () => void) => Hand | null;

/**
 * How long a worker is given, in milliseconds. Far longer than the slowest
 * phone needs, so only a worker that has stopped is given up on.
 */
export const LONGEST = 20_000;

/**
 * The ground, worked out away from the page. The worker is started at once,
 * so it is ready by the time there is something to hand it, and is handed
 * its job in the very turn `source` arrives: ahead of anything that waits on
 * what is made from `source`, such as the list being drawn, so the two go on
 * side by side. It is stopped when it is done.
 *
 * Rejects where there is no worker, where it fails or cannot be handed the
 * job, and where it has not answered within `longest` of being handed it:
 * whoever asked then does the work itself. Rejects with `source`'s own
 * reason where that fails.
 */
export function away<T>(
	start: Start,
	source: PromiseLike<T>,
	job: (ready: T) => Job,
	longest = LONGEST
): Promise<Ground | null> {
	return new Promise((resolve, reject) => {
		let hand: Hand | null = null;
		let timer: ReturnType<typeof setTimeout> | undefined;
		let over = false;
		const end = (settle: () => void) => {
			if (over) return;
			over = true;
			clearTimeout(timer);
			try {
				hand?.stop();
			} catch {
				// A worker that will not stop has nothing more to tell.
			}
			settle();
		};
		const fail = (why: string) => end(() => reject(new Error(why)));
		try {
			hand = start(
				(ground) => end(() => resolve(ground)),
				() => fail('The worker failed.')
			);
		} catch {
			return fail('The worker could not be started.');
		}
		if (!hand) return fail('There is no worker to ask.');
		if (over) return void hand.stop();
		source.then(
			(ready) => {
				if (over) return;
				try {
					hand?.send(job(ready));
					timer = setTimeout(() => fail('The worker took too long.'), longest);
				} catch {
					fail('The worker could not be asked.');
				}
			},
			(reason) => end(() => reject(reason))
		);
	});
}
