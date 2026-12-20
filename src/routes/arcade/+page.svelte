<script lang="ts">
	import { resolve } from '$app/paths';
	import { bestFor, GAMES } from '#lib/arcade/board.ts';
	import Scoreboard, { bones as boardBones } from '#lib/arcade/Scoreboard.svelte';
	import { store } from '#lib/data/store.svelte.ts';
	import type { GameId } from '#lib/data/types.ts';
	import { roomById } from '#lib/rooms.ts';
	import RoomShell from '#lib/ui/RoomShell.svelte';

	const room = roomById('arcade')!;
	const games: GameId[] = ['circle', 'reaction'];
</script>

<RoomShell {room}>
	{#snippet bones()}
		<ul class="games">
			{#each games as id (id)}
				<li class="card">
					<i class="bone art" data-shape="block"></i>
					<div class="about">
						<!-- svelte-ignore a11y_missing_content (a stand-in for a heading) -->
						<h2><i class="bone" style:--bone-w="62%"></i></h2>
						<div class="lines">
							<i class="bone"></i>
							<i class="bone" style:--bone-w="72%"></i>
						</div>
						<p class="small"><i class="bone" style:--bone-w="11em"></i></p>
						<i class="bone" data-shape="block" style:--bone-w="4.6em"></i>
					</div>
					{@render boardBones(3)}
				</li>
			{/each}
		</ul>
	{/snippet}

	<ul class="games">
		{#each games as id (id)}
			{const game = $derived(GAMES[id])}
			{const best = $derived(bestFor(store.db.scores, id, store.me?.id))}
			<li class="card">
				<div class="art" data-game={id} aria-hidden="true">
					{#if id === 'circle'}
						<svg viewBox="0 0 120 120">
							<path
								d="M60 14c27 1 45 20 46 45 1 28-20 47-46 47-27 0-46-20-46-46 0-25 17-44 42-46"
								fill="none"
								stroke="currentColor"
								stroke-width="5"
								stroke-linecap="round"
							/>
						</svg>
					{:else}
						<svg viewBox="0 0 120 120">
							<circle cx="60" cy="60" r="44" fill="none" stroke="currentColor" stroke-width="5" />
							<path
								d="M60 30v30l20 12"
								fill="none"
								stroke="currentColor"
								stroke-width="5"
								stroke-linecap="round"
							/>
						</svg>
					{/if}
				</div>
				<div class="about">
					<h2 class="display">{game.name}</h2>
					<p>{game.about}</p>
					<p class="small muted">
						{best ? `Your best: ${game.show(best.value)}` : 'You have not played yet.'}
					</p>
					<a class="btn" data-kind="primary" href={resolve(game.path)}>Play</a>
				</div>
				<Scoreboard game={id} limit={5} />
			</li>
		{/each}
	</ul>
	<p class="more muted small">
		Have a game in mind? The arcade is a folder of small pages: add one under
		<span class="mono">src/routes/arcade</span> and send a pull request.
	</p>
</RoomShell>

<style>
	.games {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--cell);
	}

	.card {
		display: grid;
		grid-template-columns: calc(var(--cell) * 3) minmax(0, 1fr);
		gap: 20px;
		padding: 20px;
	}

	.art {
		display: grid;
		place-items: center;
		aspect-ratio: 1;
		color: color-mix(in srgb, var(--room) var(--name-mix), var(--text-primary));
		background: color-mix(in srgb, var(--room) var(--tile-mix), var(--bg-elevated));
		border: 1px solid color-mix(in srgb, var(--room) var(--tile-edge-mix), var(--tile-edge-base));
		border-radius: var(--radius-control);
	}

	.art svg {
		width: 70%;
	}

	/* The picture's place while there is no picture: the same square, with no ink of its own. */
	.bone.art {
		height: auto;
		border: 0;
	}

	.lines,
	.about h2,
	.about .small {
		width: 100%;
	}

	.about {
		display: grid;
		gap: 8px;
		justify-items: start;
		align-content: start;
	}

	h2 {
		font-size: 1.5rem;
	}

	.card :global(.board) {
		grid-column: 1 / -1;
		padding-top: 16px;
		border-top: 1px solid var(--border-subtle);
	}

	.more {
		margin-top: var(--cell);
	}

	@media (max-width: 900px) {
		.games {
			grid-template-columns: minmax(0, 1fr);
			gap: 16px;
		}
	}
</style>
