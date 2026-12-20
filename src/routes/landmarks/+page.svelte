<script lang="ts">
	import LandmarksFront from '#lib/landmarks/LandmarksFront.svelte';
	import { roomById } from '#lib/rooms.ts';
	import RoomShell from '#lib/ui/RoomShell.svelte';

	const room = roomById('landmarks')!;
</script>

<RoomShell {room}>
	<LandmarksFront />
</RoomShell>
