<!--
  Ported from aturi.to (atpota-to/aturi, `testing` at ef585dd, NetworkSide.tsx).
  Copyright (C) dame. MIT here (see LICENSE); GPL-3.0-or-later in aturi.

  A counted row with a bar, which narrows the map to its accounts when it is a button.
-->
<script lang="ts">
	import { fmt } from '#lib/map/format.ts';

	let {
		swatch,
		label,
		hint,
		count,
		value,
		of,
		fill,
		note,
		pressed,
		onclick
	}: {
		swatch?: string;
		label: string;
		hint?: string;
		count: number;
		/** What to show for the count, where it is not a plain number. */
		value?: string;
		/** What a full bar stands for. */
		of: number;
		/** The bar's length as a share of full, where it measures something other than `count` of `of`. */
		fill?: number;
		note?: string;
		pressed?: boolean;
		onclick?: () => void;
	} = $props();

	const width = $derived(of ? Math.max(count ? 1.5 : 0, 100 * (fill ?? count / of)) : 0);
</script>

{#snippet body()}
	<span class="nx-row-top">
		{#if swatch}
			<span class="nx-swatch" style:background={swatch} aria-hidden="true"></span>
		{/if}
		<span class="nx-row-label">
			{label}
			{#if hint}<small> {hint}</small>{/if}
		</span>
		<span class="mono nx-row-n">{value ?? fmt(count)}</span>
	</span>
	<span class="nx-row-bar" aria-hidden="true">
		<span style:width="{width}%" style:background={swatch}></span>
	</span>
	{#if note}
		<span class="nx-row-note">{note}</span>
	{/if}
{/snippet}

{#if onclick}
	<button type="button" class="nx-row" aria-pressed={pressed} {onclick}>
		{@render body()}
	</button>
{:else}
	<div class="nx-row">{@render body()}</div>
{/if}
