<!--
  Ported from aturi.to (atpota-to/aturi, `testing` at ef585dd, NetworkSide.tsx).
  Copyright (C) dame. MIT here (see LICENSE); GPL-3.0-or-later in aturi.

  How a set of accounts (an account's links, or the accounts that block it)
  spreads over the communities: a row for each, with how much of it the set
  holds. `own` is the account's own community, counted without it. Split
  finer (`fine`) the communities are many, so only the ones the set reaches
  get a row, and the rest are named in one line.
-->
<script lang="ts">
	import { fmt, pct } from '#lib/map/format.ts';
	import type { GraphView } from '#lib/map/networkGraph.ts';
	import CountRow from '#lib/map/side/CountRow.svelte';

	let {
		view,
		members,
		among,
		own,
		fine,
		colorBy,
		clusterColor
	}: {
		view: GraphView;
		members: readonly (readonly number[])[];
		among: ReadonlySet<number>;
		own: number;
		fine: boolean;
		colorBy: number;
		clusterColor: (cluster: number) => string;
	} = $props();

	const rows = $derived(
		members.map((list, c) => ({
			c,
			n: list.reduce((sum, pos) => sum + (among.has(pos) ? 1 : 0), 0),
			size: list.length - (own === c ? 1 : 0)
		}))
	);
	const shown = $derived(fine ? rows.filter((r) => r.n > 0) : rows);
	const none = $derived(fine ? rows.filter((r) => r.n === 0) : []);
</script>

<ul class="nx-list">
	{#each shown as { c, n, size } (c)}
		<li>
			<CountRow
				swatch={colorBy < 0 ? clusterColor(c) : undefined}
				label="Community {view.clusters[c]}"
				count={n}
				of={size}
				note={size
					? `${pct((100 * n) / size)} of its ${fmt(size)}${own === c ? ' others' : ''}`
					: undefined}
			/>
		</li>
	{/each}
</ul>
{#if none.length > 0}
	<p class="nx-hint">None in {none.map((r) => view.clusters[r.c]).join(', ')}.</p>
{/if}
