import { readFileSync } from 'node:fs';
import { slugsFor } from '#lib/directory/members.ts';
import type { EntryGenerator } from './$types';

/**
 * A page for every account in the graph file, written when the site is
 * built, so each one has an address of its own on a plain static host.
 */
export const entries: EntryGenerator = () => {
	const graph = JSON.parse(readFileSync('static/graph/simcluster.json', 'utf8')) as {
		nodes: { did: string; handle: string }[];
	};
	return slugsFor(graph.nodes).map((account) => ({ account }));
};
