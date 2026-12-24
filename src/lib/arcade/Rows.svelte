<script lang="ts" module>
	export { bones };

	/** One player's row on a board. `note` is a few words on how the score came about. */
	export type Row = { by: Author; shown: string; note?: string };
</script>

<script lang="ts">
	import { store } from '#lib/data/store.svelte.ts';
	import type { Author } from '#lib/data/types.ts';
	import Disc from '#lib/ui/Disc.svelte';
	import { moved, rise } from '#lib/ui/motion.ts';
	import Roll from '#lib/ui/Roll.svelte';

	/**
	 * A board's rows, best first, one a player. A better score moves their row
	 * up the board and rolls its figure over. Scoreboard.svelte has them for
	 * the Arcade's own games and ElsewhereCabinet.svelte for the ones made
	 * elsewhere.
	 */
	let { rows }: { rows: readonly Row[] } = $props();
</script>

<!-- What stands in for the rows until the scores have been read. -->
{#snippet bones(rows: number = 4)}
	<ol>
		{#each { length: rows }, i (i)}
			<li>
				<i class="bone" style:--bone-w="1ch"></i>
				<i class="bone" data-shape="disc" style:--bone-s="22px"></i>
				<i class="bone" style:--bone-w="{[58, 42, 66, 48, 36][i % 5]}%"></i>
				<i class="bone" style:--bone-w="3em"></i>
			</li>
		{/each}
	</ol>
{/snippet}

<ol>
	{#each rows as row, i (row.by.id)}
		<li
			data-you={row.by.id === store.me?.id || undefined}
			animate:moved={{ i }}
			in:rise={{ y: 0, delay: 100 }}
			out:rise
		>
			<span class="rank mono">{i + 1}</span>
			<Disc author={row.by} size={22} />
			<span class="who">
				<span class="name">{row.by.name}</span>
				{#if row.note}<span class="small muted">{row.note}</span>{/if}
			</span>
			<span class="value mono"><Roll value={row.shown} /></span>
		</li>
	{/each}
</ol>

<style>
	ol {
		display: grid;
		gap: 2px;
	}

	li {
		display: grid;
		grid-template-columns: 20px auto minmax(0, 1fr) auto;
		align-items: center;
		gap: 8px;
		min-height: 34px;
		padding: 0 8px;
		border-radius: var(--radius-control);
	}

	li[data-you] {
		background: var(--accent-soft);
	}

	.rank {
		color: var(--text-tertiary);
	}

	.who {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 8px;
		min-width: 0;
	}

	.name {
		max-width: 100%;
		font-weight: 600;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.value {
		font-weight: 500;
	}
</style>
