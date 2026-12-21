<script lang="ts">
	import MeditationRoom, { bones } from '#lib/meditation/MeditationRoom.svelte';
	import { roomById } from '#lib/rooms.ts';
	import RoomShell from '#lib/ui/RoomShell.svelte';

	const room = roomById('meditation')!;
</script>

<RoomShell {room} {bones}>
	<MeditationRoom />
</RoomShell>
