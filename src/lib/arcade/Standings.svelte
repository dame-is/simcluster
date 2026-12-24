<script lang="ts">
	import { store } from '#lib/data/store.svelte.ts';
	import Disc from '#lib/ui/Disc.svelte';
	import { moved, rise } from '#lib/ui/motion.ts';
	import Roll from '#lib/ui/Roll.svelte';
	import { standings } from './board.ts';
	import { ELSEWHERE, ELSEWHERE_IDS } from './elsewhere.ts';
	import { elsewhere } from './elsewhere.svelte.ts';
	import { period } from './period.svelte.ts';
	import { bones as rowBones } from './Rows.svelte';

	/**
	 * The whole Arcade as one table: the top three on each game's board come
	 * first, second and third there, and players are ranked by how many of
	 * each they hold. It counts the same stretch of time as the boards. The
	 * scores at games made elsewhere are read after the rest
	 * (elsewhere.svelte.ts) and join the table when they come, and it says so
	 * if they don't.
	 */
	let { limit = 10 }: { limit?: number } = $props();

	const rows = $derived(standings(store.db.scores, period.since, limit, elsewhere.boards));
	const absent = $derived(
		ELSEWHERE_IDS.filter((id) => elsewhere.status(id) === 'failed')
			.map((id) => ELSEWHERE[id].name)
			.join(' and ')
	);
	const PLACES = ['1st', '2nd', '3rd'] as const;
</script>

{#if rows.length}
	<table>
		<thead>
			<tr>
				<th scope="col"><span class="sr-only">Rank</span></th>
				<th scope="col" class="who">Player</th>
				{#each PLACES as place (place)}
					<th scope="col" class="n">{place}</th>
				{/each}
				<th scope="col" class="n">Games</th>
			</tr>
		</thead>
		<tbody>
			{#each rows as row, i (row.by.id)}
				<tr
					data-you={row.by.id === store.me?.id || undefined}
					animate:moved={{ i }}
					in:rise={{ y: 0, delay: 100 }}
					out:rise
				>
					<td class="rank mono">{i + 1}</td>
					<th scope="row" class="who">
						<span class="player">
							<Disc author={row.by} size={22} />
							<span class="name">{row.by.name}</span>
						</span>
					</th>
					{#each row.medals as count, place (place)}
						<td class="n mono" data-place={place} data-none={!count || undefined}>
							{#if count}<Roll value={count} />{:else}<span aria-label="none">·</span>{/if}
						</td>
					{/each}
					<td class="n mono played"><Roll value={row.played} /></td>
				</tr>
			{/each}
		</tbody>
	</table>
{:else if elsewhere.all === 'reading'}
	{@render rowBones(3)}
{:else}
	<p class="small muted">
		{period.span === 'week'
			? 'Nobody has played in the last 7 days.'
			: 'Nobody has played yet. The table fills in as scores come in.'}
	</p>
{/if}
{#if absent}
	<p class="small muted">New scores at {absent} didn’t load, so some may be missing here.</p>
{/if}

<style>
	table {
		width: 100%;
		border-collapse: separate;
		border-spacing: 0 2px;
	}

	th,
	td {
		height: 34px;
		padding: 0 8px;
		text-align: left;
		font-weight: inherit;
		white-space: nowrap;
	}

	thead th {
		height: auto;
		padding-bottom: 4px;
		font-size: 0.86rem;
		color: var(--text-tertiary);
	}

	.n {
		width: 3.2em;
		text-align: right;
	}

	.who {
		width: 100%;
		max-width: 0;
	}

	.player {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
	}

	.name {
		font-weight: 600;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.rank {
		width: 20px;
		color: var(--text-tertiary);
	}

	tbody td:first-child {
		border-radius: var(--radius-control) 0 0 var(--radius-control);
	}

	tbody td:last-child {
		border-radius: 0 var(--radius-control) var(--radius-control) 0;
	}

	tr[data-you] > * {
		background: var(--accent-soft);
	}

	td[data-place='0']:not([data-none]) {
		font-weight: 700;
	}

	td[data-none] {
		color: var(--text-faint);
	}

	.played {
		color: var(--text-secondary);
	}
</style>
