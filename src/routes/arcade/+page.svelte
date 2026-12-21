<script lang="ts">
	import { resolve } from '$app/paths';
	import { bestFor, GAME_IDS, GAMES } from '#lib/arcade/board.ts';
	import { MODES } from '#lib/arcade/modes.ts';
	import GameArt from '#lib/arcade/GameArt.svelte';
	import Period from '#lib/arcade/Period.svelte';
	import Scoreboard, { bones as boardBones } from '#lib/arcade/Scoreboard.svelte';
	import Standings from '#lib/arcade/Standings.svelte';
	import { store } from '#lib/data/store.svelte.ts';
	import { roomById } from '#lib/rooms.ts';
	import RoomShell from '#lib/ui/RoomShell.svelte';

	const room = roomById('arcade')!;
</script>

<RoomShell {room}>
	{#snippet bones()}
		<section class="standings card panel">
			<div class="head">
				<!-- svelte-ignore a11y_missing_content (a stand-in for a heading) -->
				<h2><i class="bone" style:--bone-w="6em"></i></h2>
			</div>
			<p class="small lines">
				<i class="bone"></i>
				<i class="bone" style:--bone-w="54%"></i>
			</p>
			{@render boardBones(3)}
		</section>
		<ul class="games">
			{#each GAME_IDS as id (id)}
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

	<section class="standings card panel" aria-labelledby="standings-title">
		<div class="head">
			<h2 id="standings-title" class="display">Standings</h2>
			<Period />
		</div>
		<p class="small muted">
			The top three on each game’s board come first, second and third there. Players are ranked by
			firsts, then seconds, then thirds.
		</p>
		<Standings />
	</section>

	<ul class="games">
		{#each GAME_IDS as id (id)}
			{const game = $derived(GAMES[id])}
			{const best = $derived(bestFor(store.db.scores, id, store.me?.id))}
			<li class="card">
				<div class="art" data-game={id}>
					<GameArt art={game.art} />
				</div>
				<div class="about">
					<h2 class="display">{game.name}</h2>
					<p>{game.about}</p>
					<p class="small muted">
						{#if best}
							Your best: {game.show(best.value)}
						{:else}
							You have not played {game.ranked ? `${MODES[game.ranked].name} ` : ''}yet.
						{/if}
					</p>
					<a class="btn" data-kind="primary" href={resolve(game.path)}>Play</a>
				</div>
				<Scoreboard game={id} mode={game.ranked} limit={5} />
			</li>
		{/each}
	</ul>
	<p class="more muted small">
		Every score is saved in the account of whoever played, in the group’s rooms, where other members
		can read it. The boards take each other’s word for them. Have a game in mind? The arcade is a
		folder of small pages: add one under
		<span class="mono">src/routes/arcade</span> and send a pull request.
	</p>
</RoomShell>

<style>
	.standings {
		display: grid;
		gap: 10px;
		margin-bottom: var(--cell);
	}

	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 8px 16px;
	}

	.standings .lines {
		display: grid;
		gap: 6px;
	}

	.games {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--cell);
	}

	.games .card {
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

	.art :global(svg) {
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

	.games .card :global(.board) {
		grid-column: 1 / -1;
		padding-top: 16px;
		border-top: 1px solid var(--border-subtle);
	}

	.more {
		margin-top: var(--cell);
		max-width: 60ch;
	}

	@media (max-width: 900px) {
		.games {
			grid-template-columns: minmax(0, 1fr);
			gap: 16px;
		}
	}
</style>
