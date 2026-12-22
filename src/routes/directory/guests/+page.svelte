<script lang="ts">
	import GuestsList, { bones } from '#lib/directory/GuestsList.svelte';
	import { loadDirectory } from '#lib/directory/load.ts';
	import { roomById } from '#lib/rooms.ts';
	import RoomShell from '#lib/ui/RoomShell.svelte';
	import Skeleton from '#lib/ui/Skeleton.svelte';

	const room = roomById('directory')!;
</script>

<!-- The group's guests, each with their pass, for its members to see. -->
<RoomShell {room} title="Guests">
	<Skeleton of={loadDirectory()} label="Reading the list…" {bones}>
		{#snippet children(directory)}
			<GuestsList {directory} />
		{/snippet}
		{#snippet failed()}
			<p>The list didn't load. Reload the page to try again.</p>
		{/snippet}
	</Skeleton>
</RoomShell>
