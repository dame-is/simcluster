<script lang="ts">
	import ListeningRoom from '#lib/listening/ListeningRoom.svelte';
	import { roomById } from '#lib/rooms.ts';
	import RoomShell from '#lib/ui/RoomShell.svelte';

	const room = roomById('listening')!;
</script>

<RoomShell {room}>
	<ListeningRoom />
</RoomShell>
