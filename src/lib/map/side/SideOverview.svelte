<!--
  Ported from aturi.to (atpota-to/aturi, `testing` at ef585dd, NetworkSide.tsx).
  Copyright (C) dame. MIT here (see LICENSE); GPL-3.0-or-later in aturi.

  The graph as a whole, before an account is picked: its communities, its
  kinds, and its most linked accounts, every one of them a button.
-->
<script lang="ts">
	import { fmt } from '#lib/map/format.ts';
	import { ancestorOf, RUNS } from '#lib/map/networkCommunities.ts';
	import { clusterMembers, facetCounts } from '#lib/map/networkGraph.ts';
	import { portraitOf } from '#lib/map/networkPortraits.ts';
	import { loadPortraits } from '#lib/map/sample.ts';
	import AccountRow from '#lib/map/side/AccountRow.svelte';
	import CommunityRow from '#lib/map/side/CommunityRow.svelte';
	import CommunityTree from '#lib/map/side/CommunityTree.svelte';
	import FacetSection from '#lib/map/side/FacetSection.svelte';
	import Portrait from '#lib/map/side/Portrait.svelte';
	import Section from '#lib/map/side/Section.svelte';
	import { sameSpot, SHORT, type SideProps, type Spot } from '#lib/map/side/shared.ts';

	let {
		sample,
		view,
		colorBy,
		valueColor,
		clusterColor,
		levels,
		level,
		spot,
		onSpot,
		onOpen,
		onPreview
	}: SideProps = $props();

	const members = $derived(clusterMembers(view));
	// Coloured by community, the breakdown under each community is the first facet's.
	const facetAt = $derived(colorBy >= 0 ? colorBy : sample.facets.findIndex((f) => !f.list));
	const toggle = (next: Spot) => onSpot(sameSpot(spot, next) ? null : next);
	const handleOf = (pos: number) => sample.nodes[view.ids[pos]].handle;
	const top = $derived(
		view.ids
			.map((_, i) => i)
			.sort((a, b) => view.degree[b] - view.degree[a] || a - b)
			.slice(0, SHORT)
	);

	// The portraits, read the first time a community is picked. A graph with no portraits file has none.
	const portraits = $derived(spot?.kind === 'cluster' ? loadPortraits(sample.id) : null);
	/** The accounts of a community on some level, as the portraits file names them. */
	const didsOf = (at: number, c: number) =>
		view.ids.flatMap((id, pos) =>
			ancestorOf(levels, level, view.cluster[pos], at) === c ? [sample.nodes[id].did] : []
		);

	const facets = $derived(
		sample.facets.flatMap((f, at) => {
			if (!f.list && at !== facetAt) return [];
			const own = facetCounts(sample, view, at);
			const rows = f.values
				.map((value, i) => ({ value, i, n: own[i] }))
				.filter((r) => r.n > 0 && !(f.list && r.value.muted));
			if (f.list) rows.sort((a, b) => b.n - a.n || a.i - b.i);
			const most = f.list ? Math.max(1, ...rows.map((r) => r.n)) : view.ids.length;
			return [{ f, at, rows, most }];
		})
	);
</script>

<!-- Under the picked community's row: its portrait, found by exactly the accounts it holds. -->
{#snippet portraitFor(at: number, c: number)}
	{#await portraits}
		<p class="nx-portrait-wait" role="status">
			<span class="sr-only">Loading its portrait…</span>
			<i class="bone" style:--bone-w="38%" aria-hidden="true"></i>
			<i class="bone" aria-hidden="true"></i>
			<i class="bone" style:--bone-w="84%" aria-hidden="true"></i>
		</p>
	{:then file}
		{#if file}
			{const dids = $derived(didsOf(at, c))}
			{const portrait = $derived(portraitOf(file, view.id, dids))}
			{#if portrait}
				<Portrait {portrait} {file} />
			{:else if dids.length < file.min}
				<p class="nx-hint nx-portrait-wait">
					Too few accounts for a portrait: it takes {file.min}.
				</p>
			{/if}
		{/if}
	{:catch}
		<!-- Portraits that don't load are left out; the map works without them. -->
	{/await}
{/snippet}

<aside class="nx-pane" aria-label="About {sample.title}">
	<div class="nx-about">
		<h2>{sample.title}</h2>
		<p class="nx-text">{sample.summary}</p>
		<p class="mono nx-count">
			{fmt(view.ids.length)} accounts · {fmt(view.links)} pairs of {sample.link.many}
		</p>
	</div>

	<Section
		title="Communities"
		meta={level ? `each split ${level === 1 ? 'once' : 'twice'}` : 'found in the links'}
	>
		{#if level > 0}
			<p class="nx-hint">
				Each community split again by the {sample.link.many} among its own accounts. Firm: how often two
				of its members were put together when the split was run {RUNS - 1} more times. 100% is the same
				group every time; near 50%, the runs disagreed about where it ends.
			</p>
			<CommunityTree
				{sample}
				{view}
				{colorBy}
				{valueColor}
				{clusterColor}
				{levels}
				{level}
				{members}
				{facetAt}
				{spot}
				onToggle={toggle}
				detail={portraitFor}
			/>
		{:else}
			<ul class="nx-list">
				{#each members as list, c (c)}
					{const here: Spot = $derived({ kind: 'cluster', cluster: c, level: 0 })}
					<li>
						<CommunityRow
							{sample}
							{view}
							label={view.clusters[c]}
							{list}
							color={colorBy < 0 ? clusterColor(c) : undefined}
							{valueColor}
							{facetAt}
							pressed={sameSpot(spot, here)}
							onclick={() => toggle(here)}
						/>
						{#if sameSpot(spot, here)}
							{@render portraitFor(0, c)}
						{/if}
					</li>
				{/each}
			</ul>
		{/if}
	</Section>

	{#each facets as { f, at, rows, most } (f.key)}
		<FacetSection
			title={f.label}
			list={!!f.list}
			{rows}
			{most}
			swatch={(value) => (f.list ? undefined : valueColor(at, value))}
			pressed={(value) => sameSpot(spot, { kind: 'facet', facet: at, value })}
			onPick={(value) => toggle({ kind: 'facet', facet: at, value })}
		/>
	{/each}

	<Section title="Most linked" meta="{sample.link.many} here">
		<ul class="nx-list">
			{#each top as pos (pos)}
				<li>
					<AccountRow
						handle={handleOf(pos)}
						sub="{fmt(view.degree[pos])} {sample.link.many} · community {view.clusters[
							view.cluster[pos]
						]}"
						onclick={() => onOpen(pos)}
						onPreview={(on) => onPreview(on ? pos : -1)}
					/>
				</li>
			{/each}
		</ul>
	</Section>
</aside>
