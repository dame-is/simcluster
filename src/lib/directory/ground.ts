/*
 * The map's ground, for the small maps in the Directory, on an account's
 * card and on the Crossings board: every account's place, and the outline of
 * each community's territory, both worked out by the Map room's own code so
 * a small map is the map. Pure, so it can be tested, and so a worker can run
 * it: groundwork.ts asks for it off the page, since it takes a quarter of a
 * second on a fast computer and a second or more on a slow phone.
 */

import { ancestorOf, type CommunityLevel } from '#lib/map/networkCommunities.ts';
import { buildView, territories, type GraphSample } from '#lib/map/networkGraph.ts';

/**
 * The ground, for showing where one account sits on it: every account's
 * place, and the outline of each community's territory.
 */
export type Ground = {
	width: number;
	height: number;
	/** Each account's place, by its position in the directory. */
	x: number[];
	y: number[];
	/** The outline of each of the file's communities, in their order. */
	broad: string[];
	/** The outline of each of the finest communities, by name. They tile the broad ones. */
	fine: Map<string, string>;
	/** For each of the finest communities, the names of it and of every community it sits in. */
	within: Map<string, string[]>;
};

/** The ground of a graph, from the communities the Directory places its accounts in, to the finest. */
export function buildGround(
	sample: GraphSample,
	directory: { levels: readonly CommunityLevel[] }
): Ground | null {
	const everyone = sample.views.find((view) => view.nodes === null);
	const last = directory.levels.length - 1;
	if (!everyone || last < 0) return null;
	const view = buildView(sample, everyone.id);
	const finest = directory.levels[last];
	const tops = finest.clusters.map((_, c) => ancestorOf(directory.levels, last, c, 0));
	const outlines = last
		? territories({ ...view, cluster: finest.cluster, clusters: finest.clusters }, tops)
		: territories(view);
	return {
		width: view.width,
		height: view.height,
		x: view.x,
		y: view.y,
		broad: last ? territories(view) : outlines,
		fine: new Map(finest.clusters.map((name, c) => [name, outlines[c]])),
		within: new Map(
			finest.clusters.map((name, c) => [
				name,
				directory.levels.map(
					(level, at) => level.clusters[ancestorOf(directory.levels, last, c, at)]
				)
			])
		)
	};
}

/** The outlines of the finest communities that make up a community, whatever its level. */
export const outlinesIn = (ground: Ground, name: string): string[] =>
	[...ground.fine].flatMap(([part, d]) => (ground.within.get(part)?.includes(name) ? [d] : []));
