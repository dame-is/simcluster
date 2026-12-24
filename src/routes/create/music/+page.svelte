<!--
  Music, inside the Create room: a board for making music on. The room's
  shell lets members in and says who is in Create; the board itself is
  src/lib/create/Studio.svelte. While Music is listed as being built
  (UNDER_CONSTRUCTION in src/lib/rooms.ts), only the group's admins get past
  the shell.
-->
<script lang="ts">
	import Studio from '#lib/create/Studio.svelte';
	import { roomById, subroomById } from '#lib/rooms.ts';
	import RoomShell from '#lib/ui/RoomShell.svelte';

	const room = roomById('whiteboard')!;
	const sub = subroomById('music');
</script>

<RoomShell {room} {sub}>
	<!-- The board's shape while the site finds out who this is: the deck, and two modules folded under it. -->
	{#snippet bones()}
		<div class="wait">
			<i class="bone" data-shape="block" style:--bone-h="188px"></i>
			<i class="bone" data-shape="line" style:--bone-w="7em"></i>
			<i class="bone" data-shape="block" style:--bone-h="62px"></i>
			<i class="bone" data-shape="block" style:--bone-h="62px"></i>
		</div>
	{/snippet}
	<Studio />
</RoomShell>

<style>
	.wait {
		display: grid;
		gap: 12px;
	}
</style>
