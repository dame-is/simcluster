<script lang="ts" module>
	export { bones };
</script>

<script lang="ts">
	import { store } from '#lib/data/store.svelte.ts';
	import type { GameId } from '#lib/data/types.ts';
	import { bestFor, GAMES } from './board.ts';
	import Period from './Period.svelte';
	import Scoreboard, { bones as boardBones } from './Scoreboard.svelte';

	/** Beside a game: your best at it, and its scoreboard for all time or the last seven days. */
	let { game }: { game: GameId } = $props();

	const best = $derived(bestFor(store.db.scores, game, store.me?.id));
</script>

<!-- What stands beside a game until the scores have been read. -->
{#snippet bones()}
	<div class="card side">
		<p class="best">
			<span class="small"><i class="bone" style:--bone-w="5em"></i></span>
			<strong class="mono"><i class="bone" style:--bone-w="3.4em"></i></strong>
		</p>
		{@render boardBones(5)}
	</div>
{/snippet}

<div class="card side">
	<p class="best">
		<span class="small muted">Your best</span>
		<strong class="mono">{best ? GAMES[game].show(best.value) : 'none yet'}</strong>
	</p>
	<Scoreboard {game} />
	<Period />
</div>

<style>
	.side {
		display: grid;
		gap: 16px;
		padding: 18px;
	}

	.best {
		display: grid;
	}

	.best strong {
		font-size: 1.5rem;
		font-weight: 500;
	}
</style>
