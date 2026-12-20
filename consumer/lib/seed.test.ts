import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { communityLevels } from '#lib/map/networkCommunities.ts';
import { buildView, parseGraph } from '#lib/map/networkGraph.ts';
import { adjacency, seedRows } from './seed.ts';

const raw = JSON.parse(
	readFileSync(new URL('../../static/graph/simcluster.json', import.meta.url), 'utf8')
);

describe('seedRows', () => {
	it('orders links as the Map does, so its split finds the same groups', () => {
		const view = buildView(parseGraph(raw), 'full');
		expect(adjacency(raw.links)).toEqual(view.adj);
	});

	it('gives every account in the saved graph the community and subgroup the Map draws', () => {
		const view = buildView(parseGraph(raw), 'full');
		const finer = communityLevels(view, 1)[1];
		const rows = seedRows(raw);
		expect(rows).toHaveLength(raw.nodes.length);
		rows.forEach((row, i) => {
			expect(row.graph_index).toBe(i);
			expect(row.community).toBe(view.clusters[view.cluster[i]]);
			expect(row.subgroup).toBe(finer.clusters[finer.cluster[i]]);
			expect(row.subgroup.startsWith(row.community)).toBe(true);
		});
	});

	it('reads each account’s label from the file', () => {
		const rows = seedRows(raw);
		const core = new Set(raw.views.find((v: { id: string }) => v.id === 'core').nodes as number[]);
		rows.forEach((row, i) =>
			expect(row.graph_label).toBe(core.has(i) ? 'simcluster' : 'simcluster-friends')
		);
		expect(rows.filter((r) => r.graph_label === 'simcluster')).toHaveLength(229);
	});
});
