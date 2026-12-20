<script lang="ts">
	import Board from '#lib/board/Board.svelte';
	import { roomById } from '#lib/rooms.ts';
	import RoomShell from '#lib/ui/RoomShell.svelte';

	const room = roomById('whiteboard')!;
</script>

<RoomShell {room}>
	<Board />
</RoomShell>
