<!--
  The Create room's front page: a door to each thing there is to make with,
  the Whiteboard and Music (src/lib/create/CreateFront.svelte). Each has a
  page of its own under this one. The room's id is `whiteboard`, which it
  was called when the board was all of it (src/lib/rooms.ts).
-->
<script lang="ts">
	import CreateFront from '#lib/create/CreateFront.svelte';
	import { roomById } from '#lib/rooms.ts';
	import RoomShell from '#lib/ui/RoomShell.svelte';

	const room = roomById('whiteboard')!;
</script>

<RoomShell {room}>
	<!-- The front's shape while the site finds out who this is: a line, and the two doors. -->
	{#snippet bones()}
		<div class="wait">
			<i class="bone" style:--bone-w="52%"></i>
			<div class="doors">
				<i class="bone" data-shape="block" style:--bone-h="210px"></i>
				<i class="bone" data-shape="block" style:--bone-h="210px"></i>
			</div>
		</div>
	{/snippet}
	<CreateFront />
</RoomShell>

<style>
	.wait {
		display: grid;
		gap: var(--cell);
	}

	.doors {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(calc(var(--cell) * 8), 1fr));
		gap: var(--cell) calc(var(--cell) / 2);
	}
</style>
