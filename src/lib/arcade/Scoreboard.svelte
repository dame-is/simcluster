<script lang="ts" module>
	export { bones };
</script>

<script lang="ts">
	import { store } from '#lib/data/store.svelte.ts';
	import type { GameId, TypingMode } from '#lib/data/types.ts';
	import Disc from '#lib/ui/Disc.svelte';
	import { moved, rise } from '#lib/ui/motion.ts';
	import Roll from '#lib/ui/Roll.svelte';
	import { leaderboard, showScore } from './board.ts';
	import { MODES } from './modes.ts';
	import { period } from './period.svelte.ts';

	/**
	 * A game's best scores, one row a player. A row is its player's, whichever
	 * score of theirs it shows, so a better score moves their row up the board
	 * and rolls its figure over. It counts the stretch of time the Arcade is
	 * set to (period.svelte.ts): all time, or the last seven days. With a
	 * `mode`, it is the board for that way of playing alone.
	 */
	let { game, mode, limit = 8 }: { game: GameId; mode?: TypingMode; limit?: number } = $props();

	const rows = $derived(leaderboard(store.db.scores, game, limit, period.since, mode));
</script>

<!-- What stands in for a scoreboard until the scores have been read. -->
{#snippet bones(rows: number = 4)}
	<div class="board">
		<!-- svelte-ignore a11y_missing_content (a stand-in for a heading) -->
		<h3><i class="bone" style:--bone-w="6.5em"></i></h3>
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
	</div>
{/snippet}

<div class="board">
	<h3>Scoreboard{mode ? `: ${MODES[mode].name}` : ''}</h3>
	{#if rows.length}
		<ol>
			{#each rows as score, i (score.by.id)}
				<li
					data-you={score.by.id === store.me?.id || undefined}
					animate:moved={{ i }}
					in:rise={{ y: 0, delay: 100 }}
					out:rise
				>
					<span class="rank mono">{i + 1}</span>
					<Disc author={score.by} size={22} />
					<span class="who">{score.by.name}</span>
					<span class="value mono"><Roll value={showScore(game, score.value, mode)} /></span>
				</li>
			{/each}
		</ol>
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
		font-weight: 600;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.value {
		font-weight: 500;
	}
</style>
