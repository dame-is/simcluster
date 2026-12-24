<!--
  Music, inside the Create room. It opens on the group's shelf, a gallery
  of every tape a member has saved, and the board for making one is a level
  down, at /create/music?board. The room's shell lets members in and says
  who is in Create; what is on the page is src/lib/create/Music.svelte.
  Music has been open to every member since 24 December 2026; before that
  only the group's admins got past the shell, while it was tried.
-->
<script lang="ts">
	import { page } from '$app/state';
	import Music from '#lib/create/Music.svelte';
	import { onBoard } from '#lib/create/pages.ts';
	import { roomById, subroomById } from '#lib/rooms.ts';
	import RoomShell from '#lib/ui/RoomShell.svelte';

	const room = roomById('whiteboard')!;
	const sub = subroomById('music');
	const board = $derived(onBoard(page.url.search));
</script>

<RoomShell {room} {sub}>
	<!--
	  The page's shape while the site finds out who this is. The board: the deck, and two
	  modules folded under it. The shelf: the small deck, the keys for looking through it,
	  and a row of cassettes.
	-->
	{#snippet bones()}
		<div class="wait">
			{#if board}
				<i class="bone" data-shape="block" style:--bone-h="188px"></i>
				<i class="bone" data-shape="line" style:--bone-w="7em"></i>
				<i class="bone" data-shape="block" style:--bone-h="62px"></i>
				<i class="bone" data-shape="block" style:--bone-h="62px"></i>
			{:else}
				<i class="bone" data-shape="block" style:--bone-h="148px"></i>
				<i class="bone" data-shape="line" style:--bone-w="9em"></i>
				<i class="bone" data-shape="block" style:--bone-h="64px"></i>
				<div class="tapes">
					{#each [0, 1, 2, 3] as n (n)}
						<i class="bone" data-shape="block" style:--bone-h="132px"></i>
					{/each}
				</div>
			{/if}
		</div>
	{/snippet}
	<Music />
</RoomShell>

<style>
	.wait {
		display: grid;
		gap: 12px;
	}

	.tapes {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
		gap: 14px;
	}
</style>
