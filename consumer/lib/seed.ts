/**
 * The accounts in the Map's saved graph (static/graph/simcluster.json),
 * with the community and subgroup the Map draws each in. The subgroups are
 * the Map's own first split ("finer"), found with the Map's own code, so a
 * group called A1 here is the A1 on the Map. Run again whenever the graph
 * file is rebuilt (`node consumer/main.ts seed`).
 */

import { communityLevels } from '../../src/lib/map/networkCommunities.ts';

export type SeedRow = {
	did: string;
	handle: string | null;
	graph_label: string | null;
	community: string;
	subgroup: string;
	graph_index: number;
};

type GraphFile = {
	nodes: { did: string; handle?: string; f?: number[] }[];
	facets: { key: string; values: { label: string }[] }[];
	views: { id: string; nodes: number[] | null; c: number[]; clusters: string[] }[];
	links: number[][];
};

const LABELS: Record<string, string> = {
	Simcluster: 'simcluster',
	Simfriends: 'simcluster-friends'
};

/**
 * Each account's links in the full view, ordered as the Map orders them
 * (buildView in src/lib/map/networkGraph.ts: most linked first, then by
 * position). The order matters: the split visits links in it.
 */
export function adjacency(links: readonly (readonly number[])[]): number[][] {
	const adj: number[][] = links.map(() => []);
	links.forEach((list, a) => {
		for (const b of list) {
			if (b < 0 || b >= links.length) continue;
			adj[a].push(b);
			adj[b].push(a);
		}
	});
	const degree = adj.map((list) => list.length);
	adj.forEach((list) => list.sort((x, y) => degree[y] - degree[x] || x - y));
	return adj;
}

export function seedRows(raw: unknown): SeedRow[] {
	const graph = raw as GraphFile;
	if (!Array.isArray(graph?.nodes) || !Array.isArray(graph.views) || !Array.isArray(graph.links)) {
		throw new Error('not a graph file: it needs nodes, views and links');
	}
	const full = graph.views.find((v) => v.nodes === null) ?? graph.views[0];
	if (full.nodes !== null) throw new Error('the graph file has no view of every account');
	const groupFacet = graph.facets.findIndex((f) => f.key === 'group');
	const levels = communityLevels(
		{ adj: adjacency(graph.links), cluster: full.c, clusters: full.clusters },
		1
	);
	const finer = levels[1] ?? levels[0];
	return graph.nodes.map((node, i) => {
		const groupValue = groupFacet >= 0 ? node.f?.[groupFacet] : undefined;
		const label =
			groupValue === undefined ? undefined : graph.facets[groupFacet].values[groupValue]?.label;
		return {
			did: node.did,
			handle: node.handle ?? null,
			graph_label: (label && LABELS[label]) ?? null,
			community: full.clusters[full.c[i]],
			subgroup: finer.clusters[finer.cluster[i]],
			graph_index: i
		};
	});
}
