<script lang="ts">
	import { onMount } from 'svelte';
	import { count } from '#lib/data/text.ts';
	import CommitRow from './CommitRow.svelte';
	import { forge } from './forge.svelte.ts';
	import { tangledAt } from './link.ts';

	/**
	 * Every change on the default branch, newest first, read a page at a
	 * time. Pressing a change's first line folds out the rest of its message;
	 * its short name opens it on Tangled, with every line it changed.
	 */

	onMount(() => {
		if (!forge.history.length) void forge.more();
	});
</script>

<section class="history" aria-labelledby="history-title">
	<div class="head">
		<h3 id="history-title">Every change</h3>
		{#if forge.total !== null}
			<span class="small muted count">{count(forge.total, 'change')} on {forge.ref}</span>
		{/if}
		<a class="small" href={tangledAt(forge.ref).commits} target="_blank" rel="noopener noreferrer">
			On tangled.org
		</a>
	</div>

	{#if !forge.history.length && forge.historyBusy}
		<ol class="list card" aria-hidden="true">
			{#each [68, 52, 74, 46, 60] as w, i (i)}
				<li>
					<i class="bone" style:--bone-w="{w}%"></i><i class="bone small" style:--bone-w="8em"></i>
				</li>
			{/each}
		</ol>
	{:else if forge.history.length}
		<ol class="list card">
			{#each forge.history as commit (commit.hash)}
				<li><CommitRow {commit} full /></li>
			{/each}
		</ol>
	{/if}

	{#if forge.historyFailed}
		<p class="small" role="alert">
			The knot didn’t send the changes.
			<button class="btn" data-size="small" type="button" onclick={() => forge.more()}>
				Try again
			</button>
		</p>
	{:else if forge.history.length && !forge.historyDone}
		<button
			class="btn more"
			data-size="small"
			type="button"
			disabled={forge.historyBusy}
			onclick={() => forge.more()}
		>
			{forge.historyBusy ? 'Reading…' : 'Older changes'}
		</button>
	{:else if forge.historyDone}
		<p class="small muted">That’s every change, back to the first.</p>
	{/if}
</section>

<style>
	.history {
		display: grid;
		gap: 12px;
		min-width: 0;
	}

	.head {
		display: flex;
		flex-wrap: wrap;
		gap: 8px 16px;
		align-items: baseline;
		justify-content: space-between;
	}

	.count {
		margin-right: auto;
	}

	.list {
		display: grid;
		padding: 0;
	}

	.list li {
		display: grid;
		gap: 6px;
		padding: 12px 14px;
		border-top: 1px solid var(--border-subtle);
	}

	.list li:first-child {
		border-top: none;
	}

	.more {
		justify-self: start;
	}
</style>
