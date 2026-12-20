/**
 * The saved graph, read once for the cards: the Directory's list of
 * accounts, and the map's ground (each account's place and each
 * community's outline). Both are worked out by the rooms' own code, so the
 * map on a card is the Map room's map.
 *
 * Read from the project's root, where the site is built and the tests run.
 */

import { readFileSync } from 'node:fs';
import { buildGround, type Ground } from '#lib/directory/ground.ts';
import { buildDirectory, type Directory, type Member } from '#lib/directory/members.ts';
import { parseGraph } from '#lib/map/networkGraph.ts';

export type World = {
	directory: Directory;
	ground: Ground | null;
	/** Each account by the name of its page, in lower case. */
	bySlug: ReadonlyMap<string, Member>;
};

let made: World | undefined;

export function world(): World {
	if (!made) {
		const sample = parseGraph(JSON.parse(readFileSync('static/graph/simcluster.json', 'utf8')));
		const directory = buildDirectory(sample);
		made = { directory, ground: buildGround(sample, directory), bySlug: directory.bySlug };
	}
	return made;
}
