<script lang="ts" module>
	export { bones };
</script>

<script lang="ts">
	import { store } from '#lib/data/store.svelte.ts';
	import { ordinal } from '#lib/data/text.ts';
	import Disc from '#lib/ui/Disc.svelte';
	import { fold } from '#lib/ui/motion.ts';
	import { standings } from './board.ts';
	import { placeOn } from './cabinet.ts';
	import { elsewhere } from './elsewhere.svelte.ts';
	import Period from './Period.svelte';
	import { period } from './period.svelte.ts';
	import Standings from './Standings.svelte';

	/**
	 * The standings in one line across the top of the Arcade: the three in
	 * front, and where you are. Pressing it unfolds the whole table
	 * (Standings.svelte), what the places mean, and the choice of which
	 * stretch of time every board counts (Period.svelte). The line waits for
	 * the scores at games made elsewhere, as the table does, so the three it
	 * names are not three that are about to change, and says so under itself
	 * when some of those scores didn't load.
	 */
	const table = $derived(standings(store.db.scores, period.since, Infinity, elsewhere.boards));
	const front = $derived(table.slice(0, 3));
	const mine = $derived(placeOn(table, store.me?.id));
	let open = $state(false);
	const uid = $props.id();
</script>

<!-- The line until the scores have been read. -->
{#snippet bones()}
	<i class="bone line" data-shape="block"></i>
{/snippet}

<section class="podium" data-open={open || undefined}>
	<h2>
		<button
			class="line"
			type="button"
			aria-expanded={open}
			aria-controls="{uid}-table"
			onclick={() => (open = !open)}
		>
			<span class="what mono">Standings{period.span === 'week' ? ', last 7 days' : ''}</span>
			{#if elsewhere.all === 'reading'}
				<span class="front"><i class="bone" style:--bone-w="9em"></i></span>
			{:else if front.length}
				<span class="front">
					{#each front as row, i (row.by.id)}
						<span class="place">
							<span class="rank mono">{i + 1}</span>
							<Disc author={row.by} size={22} />
							<span class="name" aria-hidden="true">{row.by.name}</span>
						</span>
					{/each}
				</span>
				{#if mine}<span class="you mono">You {ordinal(mine.place)}</span>{/if}
			{:else}
				<span class="front none">
					{period.span === 'week'
						? 'Nobody has played in the last 7 days'
						: 'Nobody has played yet'}
				</span>
			{/if}
			<svg class="chevron" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
				<path d="m3 6 5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.6" />
			</svg>
		</button>
	</h2>
	{#if elsewhere.all === 'failed' && !open}
		<p class="short small muted" transition:fold>
			Some scores didn’t load, so these places may be out.
		</p>
	{/if}
	{#if open}
		<div id="{uid}-table" class="table" transition:fold>
			<div class="head">
				<p class="small muted">
					The top three on each scoreboard come first, second and third there. Players are ranked by
					firsts, then seconds, then thirds.
				</p>
				<Period />
			</div>
			<Standings />
		</div>
	{/if}
</section>

<style>
	.podium {
		--name: color-mix(in srgb, var(--room) var(--name-mix), var(--text-primary));
		--rim: color-mix(in srgb, var(--room) var(--tile-edge-mix), var(--tile-edge-base));
		margin-bottom: 16px;
		overflow: hidden;
		background: var(--bg-elevated);
		border: var(--edge) solid var(--rim);
		border-radius: var(--radius-card);
	}

	h2 {
		font: inherit;
		letter-spacing: 0;
	}

	.line {
		display: flex;
		align-items: center;
		gap: 14px;
		width: 100%;
		min-height: 48px;
		padding: 0 14px;
		text-align: left;
		background: color-mix(in srgb, var(--room) var(--tile-mix), var(--bg-elevated));
		border: 0;
		cursor: pointer;
	}

	.bone.line {
		--bone-h: calc(48px + 2 * var(--edge));
		padding: 0;
		margin-bottom: 16px;
		border-radius: var(--radius-card);
	}

	@media (hover: hover) {
		.line:hover {
			background: color-mix(in srgb, var(--room) calc(var(--tile-mix) * 1.6), var(--bg-elevated));
		}
	}

	.what {
		flex: none;
		font-weight: 600;
		color: var(--name);
	}

	.front {
		display: flex;
		flex: 1;
		align-items: center;
		gap: 14px;
		min-width: 0;
		overflow: hidden;
	}

	.none {
		color: var(--text-secondary);
	}

	.place {
		display: flex;
		align-items: center;
		gap: 6px;
		min-width: 0;
	}

	.rank {
		color: var(--text-secondary);
	}

	.name {
		max-width: 16ch;
		overflow: hidden;
		font-weight: 600;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.you {
		flex: none;
		color: var(--text-secondary);
	}

	.chevron {
		flex: none;
		color: var(--name);
		transition: rotate var(--motion-quick) var(--ease-soft);
	}

	.podium[data-open] .chevron {
		rotate: 180deg;
	}

	.short {
		padding: 8px 14px;
		border-top: 1px solid var(--rim);
	}

	.table {
		display: grid;
		gap: 12px;
		padding: 16px;
		border-top: 1px solid var(--rim);
	}

	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 8px 16px;
	}

	.head p {
		flex: 1 1 28ch;
		max-width: 62ch;
	}

	/* A phone has room for the faces and not the names, which a screen reader still reads. */
	@media (max-width: 760px) {
		.line {
			gap: 10px;
			padding: 0 12px;
		}

		.front {
			gap: 10px;
		}

		.name {
			display: none;
		}
	}
</style>
