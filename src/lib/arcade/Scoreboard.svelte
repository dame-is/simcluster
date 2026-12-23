<script lang="ts" module>
	export { bones };
</script>

<script lang="ts">
	import { store } from '#lib/data/store.svelte.ts';
	import type { GameId, TypingMode } from '#lib/data/types.ts';
	import { leaderboard, showScore } from './board.ts';
	import { MODES } from './modes.ts';
	import { period } from './period.svelte.ts';
	import Rows, { bones as rowBones } from './Rows.svelte';

	/**
	 * A game's best scores, one row a player (Rows.svelte). It counts the
	 * stretch of time the Arcade is set to (period.svelte.ts). With a `mode`,
	 * it is the board for that way of playing alone.
	 */
	let { game, mode, limit = 8 }: { game: GameId; mode?: TypingMode; limit?: number } = $props();

	const rows = $derived(
		leaderboard(store.db.scores, game, limit, period.since, mode).map((score) => ({
			by: score.by,
			shown: showScore(game, score.value, mode)
		}))
	);
</script>

<!-- What stands in for a scoreboard until the scores have been read. -->
{#snippet bones(rows: number = 4)}
	<div class="board">
		<!-- svelte-ignore a11y_missing_content (a stand-in for a heading) -->
		<h3><i class="bone" style:--bone-w="6.5em"></i></h3>
		{@render rowBones(rows)}
	</div>
{/snippet}

<div class="board">
	<h3>Scoreboard{mode ? `: ${MODES[mode].name}` : ''}</h3>
	{#if rows.length}
		<Rows {rows} />
	{:else}
		<p class="small muted">
			{period.span === 'week' ? 'No scores in the last 7 days.' : 'No scores yet. Be the first.'}
		</p>
	{/if}
</div>

<style>
	.board {
		display: grid;
		gap: 8px;
	}
</style>
