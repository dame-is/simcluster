<!--
  Ported from aturi.to (atpota-to/aturi, `testing` at ef585dd, NetworkSide.tsx).
  Copyright (C) dame. MIT here (see LICENSE); GPL-3.0-or-later in aturi.

  A list of accounts, cut short until asked for, with a field to find one in it once it is long.
-->
<script lang="ts">
	import { fmt } from '#lib/map/format.ts';
	import AccountRow from '#lib/map/side/AccountRow.svelte';
	import { LONG, SHORT, type AccountRowData } from '#lib/map/side/shared.ts';

	let {
		rows,
		label,
		first = LONG,
		onPick,
		onPreview
	}: {
		rows: AccountRowData[];
		label: string;
		/** How many rows show before "Show all". */
		first?: number;
		onPick: (pos: number) => void;
		onPreview: (pos: number) => void;
	} = $props();

	let all = $state(false);
	let filter = $state('');

	const q = $derived(filter.trim().replace(/^@/, '').toLowerCase());
	const found = $derived(q ? rows.filter((r) => r.handle.toLowerCase().includes(q)) : rows);
	const shown = $derived(all || q ? found.slice(0, 400) : found.slice(0, first));
</script>

{#if rows.length > SHORT}
	<input
		type="search"
		class="field nx-filter"
		bind:value={filter}
		placeholder="Find among {label}"
		aria-label="Find among {label}"
	/>
{/if}
<ul class="nx-list">
	{#each shown as r (r.pos)}
		<li>
			<AccountRow
				handle={r.handle}
				sub={r.sub}
				onclick={() => onPick(r.pos)}
				onPreview={(on) => onPreview(on ? r.pos : -1)}
			/>
		</li>
	{/each}
	{#if !shown.length}
		<li class="nx-pop-note">Nobody by that name.</li>
	{/if}
</ul>
{#if !all && !q && found.length > first}
	<button type="button" class="nx-more" onclick={() => (all = true)}>
		Show all {fmt(found.length)}
	</button>
{/if}
