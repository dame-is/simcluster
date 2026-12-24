<!--
  The Whiteboard, a room inside Create: one board for everyone to draw on
  (src/lib/board/Board.svelte). It was a room on the floor, at /whiteboard,
  until 24 December 2026, and is still a room of its own in every way but its
  place (INNER_ROOMS in src/lib/rooms.ts).
-->
<script lang="ts">
	import Board from '#lib/board/Board.svelte';
	import { roomById } from '#lib/rooms.ts';
	import RoomShell from '#lib/ui/RoomShell.svelte';

	const room = roomById('whiteboard')!;
</script>

<RoomShell {room} fill={6}>
	<!-- The board's shape while the rooms open: its tools in a row, and the board under them. -->
	{#snippet bones()}
		<div class="wait">
			<div class="tools">
				<i class="bone" data-shape="block" style:--bone-w="11em" style:--bone-h="32px"></i>
				<i class="bone" data-shape="block" style:--bone-w="5em" style:--bone-h="32px"></i>
				<i class="bone" data-shape="block" style:--bone-w="9em" style:--bone-h="32px"></i>
			</div>
			<i class="bone board" data-shape="block"></i>
		</div>
	{/snippet}
	<Board />
</RoomShell>

<style>
	.wait {
		display: grid;
		gap: 8px;
	}

	.tools {
		display: flex;
		gap: 8px;
		align-items: center;
		min-height: var(--cell);
	}

	/* As tall as the board is (src/lib/board/Board.svelte). */
	.board {
		--bone-h: calc(var(--window-h) - var(--bar-h) - var(--cell) * 6 - 2.5rem);
		min-height: calc(var(--cell) * 8);
	}

	/* On a phone the tools are on the dock, and the board has the rest of the window, down to it (RoomShell's `fill`). */
	@media (max-width: 760px) {
		.wait {
			flex: 1;
			grid-template-rows: minmax(0, 1fr);
			min-height: 0;
		}

		.tools {
			display: none;
		}

		.board {
			--bone-h: 100%;
			min-height: 0;
		}
	}
</style>
