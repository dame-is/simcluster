/*
 * The finer communities of the graph the site ships with, found once when
 * the site is built so that no visit has to find them again.
 *
 * The Map and the Directory split the file's communities into finer ones
 * (networkCommunities.ts) from nothing but the graph file, and the same
 * links always give the same groups. Finding them takes a browser a tenth of
 * a second on a fast computer and several times that on a slow phone, each
 * time the Feed, the Directory or someone's own card first asks for the
 * list. So vite.config.ts finds them here as the site is built, with the
 * same code, and built.ts hands them to the page.
 *
 * What is kept carries a stamp of the links and communities it was found
 * from. A page that holds some other graph (a newer file beside older code,
 * a test's small one) has a stamp that matches nothing, and finds its
 * communities itself, as every page did before. Pure, so it can be tested,
 * and so the build can run it.
 */

import {
	communityLevels,
	MAX_SPLIT,
	type Adjacency,
	type CommunityLevel
} from './networkCommunities.ts';

/** What finer communities are found from: a view's links, and the community the file gives each account. */
export type Ground = {
	adj: Adjacency;
	cluster: readonly number[];
	clusters: readonly string[];
};

/** A view's communities at every level, as the build found them, and the stamp of what they were found from. */
export type Found = { stamp: string; levels: CommunityLevel[] };

/** The parts of a graph file that decide its communities. */
export type GraphLinks = {
	nodes: readonly unknown[];
	links: readonly (readonly number[])[];
	views: readonly {
		nodes: readonly number[] | null;
		c: readonly number[];
		clusters: readonly string[];
	}[];
};

/**
 * A short mark of a ground: the same links in the same order with the same
 * communities give the same one, and any other ground a different one, as
 * near as two 32-bit sums can promise. The order of each account's links is
 * part of it, since the split visits them in that order.
 */
export function stampOf(ground: Ground): string {
	let a = 0x811c9dc5;
	let b = 0x9e3779b9;
	const add = (value: number) => {
		a = Math.imul(a ^ value, 0x01000193);
		b = Math.imul(b + value + 0x7f4a7c15, 0x85ebca6b) ^ (b >>> 13);
	};
	add(ground.adj.length);
	for (const list of ground.adj) {
		add(list.length);
		for (const other of list) add(other);
	}
	add(ground.cluster.length);
	for (const c of ground.cluster) add(c);
	add(ground.clusters.length);
	for (const name of ground.clusters) {
		add(name.length);
		for (let i = 0; i < name.length; i++) add(name.charCodeAt(i));
	}
	const hex = (n: number) => (n >>> 0).toString(16).padStart(8, '0');
	return hex(a) + hex(b);
}

/**
 * Each view of a graph file as the ground its communities are found from.
 * The links are ordered as the Map orders them (buildView in
 * networkGraph.ts) and as the Directory does (members.ts): each account's
 * most linked first, then by place. found.test.ts holds the three together.
 */
export function groundsOf(file: GraphLinks): Ground[] {
	return file.views.map((view) => {
		const ids = view.nodes ?? file.nodes.map((_, i) => i);
		const at = new Map(ids.map((id, pos) => [id, pos]));
		const adj: number[][] = ids.map(() => []);
		ids.forEach((id, pos) => {
			for (const other of file.links[id] ?? []) {
				const o = at.get(other);
				if (o === undefined) continue;
				adj[pos].push(o);
				adj[o].push(pos);
			}
		});
		const degree = adj.map((list) => list.length);
		adj.forEach((list) => list.sort((x, y) => degree[y] - degree[x] || x - y));
		return { adj, cluster: view.c, clusters: view.clusters };
	});
}

/** Every view's communities, down to the finest: what the build works out and keeps. */
export function findAll(file: GraphLinks): Found[] {
	return groundsOf(file).map((ground) => ({
		stamp: stampOf(ground),
		levels: communityLevels(ground, MAX_SPLIT)
	}));
}

/**
 * A ground's communities and `depth` levels of finer ones, as
 * `communityLevels` gives them: taken from what the build found where it
 * found this very ground, and worked out here where it did not. A level
 * depends only on the ones above it, so a shallower stack is the start of a
 * deeper one.
 */
export function pick(ground: Ground, depth: number, built: readonly Found[]): CommunityLevel[] {
	if (built.length) {
		const stamp = stampOf(ground);
		const found = built.find((one) => one.stamp === stamp);
		if (found) return found.levels.slice(0, Math.max(0, Math.min(depth, MAX_SPLIT)) + 1);
	}
	return communityLevels(ground, depth);
}
