<script lang="ts">
	import CreateFront from '#lib/create/CreateFront.svelte';
	import { roomById } from '#lib/rooms.ts';
	import RoomShell from '#lib/ui/RoomShell.svelte';

	const room = roomById('create')!;
</script>

<RoomShell {room}>
	<CreateFront />
</RoomShell>
