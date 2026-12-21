<script lang="ts">
	import Board from '#lib/board/Board.svelte';
	import { roomById, SUBROOMS } from '#lib/rooms.ts';
	import RoomShell from '#lib/ui/RoomShell.svelte';

	const room = roomById('create')!;
	const sub = SUBROOMS.find((s) => s.id === 'whiteboard')!;
</script>

<RoomShell {room} {sub}>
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
		--bone-h: calc(100dvh - var(--bar-h) - var(--cell) * 6 - 2.5rem);
		min-height: calc(var(--cell) * 8);
	}

	/* On a phone the tools are on the dock, and the board has the room they left. */
	@media (max-width: 760px) {
		.tools {
			display: none;
		}

		.board {
			--bone-h: calc(100dvh - var(--chrome-h) - var(--cell) * 2.5);
			min-height: calc(var(--cell) * 6);
		}
	}
</style>
