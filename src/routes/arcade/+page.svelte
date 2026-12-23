<script lang="ts">
	import { untrack } from 'svelte';
	import { resolve } from '$app/paths';
	import { bestFor, GAME_IDS, GAMES } from '#lib/arcade/board.ts';
	import { MODES } from '#lib/arcade/modes.ts';
	import { ELSEWHERE_IDS } from '#lib/arcade/elsewhere.ts';
	import { elsewhere } from '#lib/arcade/elsewhere.svelte.ts';
	import ElsewhereCard from '#lib/arcade/ElsewhereCard.svelte';
	import GameCard, { bones as cardBones } from '#lib/arcade/GameCard.svelte';
	import Period from '#lib/arcade/Period.svelte';
	import Scoreboard, { bones as boardBones } from '#lib/arcade/Scoreboard.svelte';
	import Standings from '#lib/arcade/Standings.svelte';
	import { group } from '#lib/atproto/group.svelte.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { roomById } from '#lib/rooms.ts';
	import RoomShell from '#lib/ui/RoomShell.svelte';

	const room = roomById('arcade')!;

	// The scores at games made elsewhere are read once it is known who the members are.
	function look() {
		const me = store.me?.id;
		const { roster } = group;
		if (me && roster && !document.hidden) untrack(() => elsewhere.open(me, roster));
	}
	$effect(look);
</script>

<!-- A member who went off to play one comes back with a new score. -->
<svelte:document onvisibilitychange={look} />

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
			{#each { length: GAME_IDS.length + ELSEWHERE_IDS.length }, i (i)}
				{@render cardBones()}
			{/each}
		</ul>
	{/snippet}

	<section class="standings card panel" aria-labelledby="standings-title">
		<div class="head">
			<h2 id="standings-title" class="display">Standings</h2>
			<Period />
		</div>
		<p class="small muted">
			The top three on the board of each game made here come first, second and third there. Players
			are ranked by firsts, then seconds, then thirds.
		</p>
		<Standings />
	</section>

	<ul class="games">
		{#each GAME_IDS as id (id)}
			{const game = $derived(GAMES[id])}
			{const best = $derived(bestFor(store.db.scores, id, store.me?.id))}
			<GameCard
				name={game.name}
				about={game.about}
				art={game.art}
				best={best
					? `Your best: ${game.show(best.value)}`
					: `You have not played ${game.ranked ? `${MODES[game.ranked].name} ` : ''}yet.`}
			>
				{#snippet play()}
					<a class="btn" data-kind="primary" href={resolve(game.path)}>Play</a>
				{/snippet}
				<Scoreboard game={id} mode={game.ranked} limit={5} />
			</GameCard>
		{/each}
		{#each ELSEWHERE_IDS as id (id)}
			<ElsewhereCard game={id} />
		{/each}
	</ul>
	<p class="more muted small">
		Every score at a game made here is saved in the account of whoever played, in the group’s rooms,
		where other members can read it. A game made elsewhere saves its scores itself, in public, and
		its board here shows the members’. The boards take each other’s word for them. Have a game in
		mind? The arcade is a folder of small pages: add one under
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
