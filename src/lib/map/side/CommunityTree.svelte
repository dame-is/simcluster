<!--
  Ported from aturi.to (atpota-to/aturi, `testing` at ef585dd, NetworkSide.tsx).
  Copyright (C) dame. MIT here (see LICENSE); GPL-3.0-or-later in aturi.

  The Communities list once the map is split finer: each of the file's
  communities as a heading, the finer ones found inside it under it (and on
  the second split, inside those), every one a button that narrows the map
  to it. A community that did not divide is listed once, not as a heading
  over itself.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { ancestorOf, groupDensity, MIN_SPLIT } from '#lib/map/networkCommunities.ts';
	import CommunityRow from '#lib/map/side/CommunityRow.svelte';
	import { sameSpot, type SideProps, type Spot } from '#lib/map/side/shared.ts';

	let {
		sample,
		view,
		colorBy,
		valueColor,
		clusterColor,
		levels,
		level,
		members,
		facetAt,
		spot,
		onToggle,
		detail
	}: Pick<
		SideProps,
		'sample' | 'view' | 'colorBy' | 'valueColor' | 'clusterColor' | 'levels' | 'level' | 'spot'
	> & {
		/** Each community on the level shown, its accounts most linked first. */
		members: number[][];
		facetAt: number;
		onToggle: (spot: Spot) => void;
		/** What opens under the picked community's row (its portrait), by level and community. */
		detail: Snippet<[level: number, cluster: number]>;
	} = $props();

	const many = $derived(sample.link.many);
	const density = $derived(groupDensity(view.adj, view.cluster, view.clusters.length));
	// Each community on each level, as the communities on the level shown that it holds.
	const parts = $derived(
		levels.map((stack, at) =>
			stack.clusters.map((_, c) =>
				view.clusters.flatMap((__, f) => (ancestorOf(levels, level, f, at) === c ? [f] : []))
			)
		)
	);
	const accountsOf = (at: number, c: number) =>
		parts[at][c]
			.flatMap((f) => members[f])
			.sort((a, b) => view.degree[b] - view.degree[a] || a - b);
	const childrenOf = (at: number, c: number) =>
		levels[at + 1].clusters.flatMap((_, k) => (levels[at + 1].parent[k] === c ? [k] : []));
	const firmOf = (at: number, c: number) => {
		const firm = levels[at].firmness[c];
		return firm == null ? null : `${Math.round(100 * firm)}% firm`;
	};

	const leafNotes = (c: number): string[] => {
		const tight = `${Math.round(100 * density[c])}% of its pairs are ${many}`;
		const firm = firmOf(level, c);
		if (!levels[level].whole[c]) return [`${firm ? `${firm} · ` : ''}${tight}`];
		const size = members[c].length;
		return [
			`${size < MIN_SPLIT ? 'Too few accounts to split' : 'Did not divide'}${firm ? ` · ${firm}` : ''} · ${tight}`
		];
	};
</script>

{#snippet node(at: number, c: number)}
	{#if at === level}
		{const here: Spot = $derived({ kind: 'cluster', cluster: c, level })}
		<li>
			<CommunityRow
				{sample}
				{view}
				label={view.clusters[c]}
				list={members[c]}
				color={colorBy < 0 ? clusterColor(c) : undefined}
				{valueColor}
				{facetAt}
				pressed={sameSpot(spot, here)}
				notes={leafNotes(c)}
				onclick={() => onToggle(here)}
			/>
			{#if sameSpot(spot, here)}
				{@render detail(level, c)}
			{/if}
		</li>
	{:else}
		{const kids = $derived(childrenOf(at, c))}
		{#if kids.length === 1 && levels[at + 1].whole[kids[0]]}
			{@render node(at + 1, kids[0])}
		{:else}
			{const here: Spot = $derived({ kind: 'cluster', cluster: c, level: at })}
			{const firm = $derived(firmOf(at, c))}
			<li class="nx-branch">
				<CommunityRow
					{sample}
					{view}
					label={levels[at].clusters[c]}
					list={accountsOf(at, c)}
					color={colorBy < 0 ? clusterColor(c, at) : undefined}
					{valueColor}
					{facetAt}
					pressed={sameSpot(spot, here)}
					compact
					notes={[`Splits into ${kids.length}${firm ? ` · ${firm}` : ''}`]}
					onclick={() => onToggle(here)}
				/>
				{#if sameSpot(spot, here)}
					{@render detail(at, c)}
				{/if}
				<ul class="nx-list nx-parts">
					{#each kids as k (k)}
						{@render node(at + 1, k)}
					{/each}
				</ul>
			</li>
		{/if}
	{/if}
{/snippet}

<ul class="nx-list">
	{#each levels[0].clusters as name, c (name)}
		{@render node(0, c)}
	{/each}
</ul>
