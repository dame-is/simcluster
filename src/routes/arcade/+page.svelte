<script lang="ts">
	import { GAME_IDS } from '#lib/arcade/board.ts';
	import Cabinet, { bones as cabinetBones } from '#lib/arcade/Cabinet.svelte';
	import { ELSEWHERE_IDS } from '#lib/arcade/elsewhere.ts';
	import { elsewhere } from '#lib/arcade/elsewhere.svelte.ts';
	import ElsewhereCabinet, { bones as wideBones } from '#lib/arcade/ElsewhereCabinet.svelte';
	import Podium, { bones as podiumBones } from '#lib/arcade/Podium.svelte';
	import { group } from '#lib/atproto/group.svelte.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { roomById } from '#lib/rooms.ts';
	import RoomShell from '#lib/ui/RoomShell.svelte';

	/**
	 * The Arcade's front page: the standings in one line (Podium.svelte), and
	 * a cabinet for each game. A game made elsewhere has the wide one at the
	 * head (ElsewhereCabinet.svelte); the games made here each have a small
	 * one that is the way in to its own page (Cabinet.svelte).
	 */
	const room = roomById('arcade')!;

	// The scores at games made elsewhere are read once it is known who the members are.
	function look() {
		if (!document.hidden) elsewhere.open(store.me?.id, group.roster);
	}
	$effect(look);
</script>

<!-- A member who went off to play one comes back with a new score. -->
<svelte:document onvisibilitychange={look} />

<RoomShell {room}>
	{#snippet bones()}
		{@render podiumBones()}
		<ul class="cabinets">
			{#each ELSEWHERE_IDS as id (id)}{@render wideBones()}{/each}
			{#each GAME_IDS as id (id)}{@render cabinetBones()}{/each}
		</ul>
	{/snippet}

	<Podium />

	<ul class="cabinets">
		{#each ELSEWHERE_IDS as id (id)}
			<ElsewhereCabinet game={id} />
		{/each}
		{#each GAME_IDS as id, i (id)}
			<Cabinet game={id} i={i + ELSEWHERE_IDS.length} />
		{/each}
	</ul>
	<p class="more muted small">
		Every score at a game made here is saved in the account of whoever played, in the group’s rooms,
		where other members can read it. A game made elsewhere saves its scores itself, in public, and
		its boards here show the members’. The boards take each other’s word for them. Have a game in
		mind? The arcade is a folder of small pages: add one under
		<span class="mono">src/routes/arcade</span> and send a pull request.
	</p>
</RoomShell>

<style>
	/* Two cabinets across on a phone, three in a narrow window, and all six in a row in a wide one. */
	.cabinets {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 12px;
	}

	.more {
		margin-top: var(--cell);
		max-width: 60ch;
	}

	@media (min-width: 620px) {
		.cabinets {
			grid-template-columns: repeat(3, minmax(0, 1fr));
			gap: 16px;
		}
	}

	@media (min-width: 1000px) {
		.cabinets {
			grid-template-columns: repeat(6, minmax(0, 1fr));
		}
	}
</style>
