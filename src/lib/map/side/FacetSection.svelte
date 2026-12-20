<!--
  Ported from aturi.to (atpota-to/aturi, `testing` at ef585dd, NetworkSide.tsx).
  Copyright (C) dame. MIT here (see LICENSE); GPL-3.0-or-later in aturi.

  One facet's values as counted rows. A `list` facet (every PDS host) is
  ranked and cut short until asked for.
-->
<script lang="ts">
	import { fmt } from '#lib/map/format.ts';
	import type { GraphFacetValue } from '#lib/map/networkGraph.ts';
	import CountRow from '#lib/map/side/CountRow.svelte';
	import Section from '#lib/map/side/Section.svelte';
	import { SHORT } from '#lib/map/side/shared.ts';

	let {
		title,
		list,
		rows,
		most,
		swatch,
		pressed,
		onPick
	}: {
		title: string;
		list: boolean;
		rows: { value: GraphFacetValue; i: number; n: number }[];
		/** What a full bar stands for. */
		most: number;
		swatch: (value: number) => string | undefined;
		pressed: (value: number) => boolean;
		onPick: (value: number) => void;
	} = $props();

	let all = $state(false);

	const shown = $derived(all ? rows : rows.slice(0, list ? SHORT : rows.length));
</script>

<Section {title} meta={list ? fmt(rows.length) : undefined}>
	<ul class="nx-list">
		{#each shown as r (r.i)}
			<li>
				<CountRow
					swatch={swatch(r.i)}
					label={r.value.label}
					hint={r.value.hint}
					count={r.n}
					of={most}
					pressed={pressed(r.i)}
					onclick={() => onPick(r.i)}
				/>
			</li>
		{/each}
	</ul>
	{#if list && rows.length > SHORT}
		<button type="button" class="nx-more" onclick={() => (all = !all)}>
			{all ? 'Show fewer' : `Show all ${fmt(rows.length)}`}
		</button>
	{/if}
</Section>
