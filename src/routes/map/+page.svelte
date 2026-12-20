<script lang="ts">
	import { roomById } from '#lib/rooms.ts';
	import RoomShell from '#lib/ui/RoomShell.svelte';

	const room = roomById('map')!;
</script>

<RoomShell {room}>
	<p class="muted">The map is being moved in from where it was first drawn.</p>
</RoomShell>
