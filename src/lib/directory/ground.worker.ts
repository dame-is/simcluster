/*
 * The worker that works out the map's ground (ground.ts) for the small maps,
 * so the page is free while it does. groundwork.ts starts it, hands it the
 * graph and the communities, and stops it once it has answered. It answers
 * with the ground, or with null for a graph with no view of every account.
 * An error here reaches the page as the worker failing, and the page then
 * works the ground out itself.
 */

import { buildGround } from './ground.ts';
import type { Job } from './groundwork.ts';

addEventListener('message', (event: MessageEvent<Job>) => {
	const { sample, levels } = event.data;
	postMessage(buildGround(sample, { levels }));
});
