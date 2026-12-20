<!--
  Ported from aturi.to (atpota-to/aturi, `testing` at ef585dd, NetworkSide.tsx).
  Copyright (C) dame. MIT here (see LICENSE); GPL-3.0-or-later in aturi.

  A community in the Communities list: its letter, its size, the share of
  it the first facet sets apart, a bar of how its accounts divide by that
  facet, and its most linked accounts. `compact` leaves out the bar and the
  names, for a coarser community heading the finer ones inside it; `notes`
  adds lines under the names.
-->
<script lang="ts">
	import { fmt, pct } from '#lib/map/format.ts';
	import {
		facetCounts,
		facetShare,
		type GraphSample,
		type GraphView
	} from '#lib/map/networkGraph.ts';

	let {
		sample,
		view,
		label,
		list,
		color,
		valueColor,
		facetAt,
		pressed,
		compact = false,
		notes = [],
		onclick
	}: {
		sample: GraphSample;
		view: GraphView;
		label: string;
		/** Its accounts, most linked first. */
		list: readonly number[];
		color?: string;
		valueColor: (facet: number, value: number) => string;
		facetAt: number;
		pressed: boolean;
		compact?: boolean;
		notes?: string[];
		onclick: () => void;
	} = $props();

	const facet = $derived(sample.facets[facetAt]);
	const inside = $derived(facet ? facetCounts(sample, view, facetAt, list) : []);
	const share = $derived(facet?.share ? facetShare(facet, inside) : null);
</script>

<button
	type="button"
	class="nx-row nx-community"
	data-compact={compact ? '' : undefined}
	aria-pressed={pressed}
	{onclick}
>
	<span class="nx-row-top">
		<span class="nx-letter" style:border-color={color} style:--c={color} aria-hidden="true">
			{label}
		</span>
		<span class="nx-row-label">
			Community {label}
			{#if share != null}
				<small> {pct(share)} {facet.share}</small>
			{/if}
		</span>
		<span class="mono nx-row-n">{fmt(list.length)}</span>
	</span>
	{#if facet && !compact}
		<span class="nx-stack" aria-hidden="true">
			{#each inside as n, value (value)}
				{#if n}
					<span style:flex-grow={n} style:background={valueColor(facetAt, value)}></span>
				{/if}
			{/each}
		</span>
	{/if}
	{#if !compact}
		<span class="nx-row-note">
			{list
				.slice(0, 3)
				.map((pos) => sample.nodes[view.ids[pos]].handle)
				.join(', ')}
		</span>
	{/if}
	{#each notes as note (note)}
		<span class="nx-row-note">{note}</span>
	{/each}
</button>
