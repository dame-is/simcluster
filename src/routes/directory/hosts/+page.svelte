<script lang="ts">
	import HostsList, { bones } from '#lib/directory/HostsList.svelte';
	import { loadDirectory } from '#lib/directory/load.ts';
	import { roomById } from '#lib/rooms.ts';
	import RoomShell from '#lib/ui/RoomShell.svelte';
	import Skeleton from '#lib/ui/Skeleton.svelte';

	const room = roomById('directory')!;
</script>

<!-- The servers the Directory's accounts are on, and which take new accounts. -->
<RoomShell {room} title="Hosts">
	<Skeleton of={loadDirectory()} label="Reading the list…" {bones}>
		{#snippet children(directory)}
			<HostsList {directory} />
		{/snippet}
		{#snippet failed()}
			<p>The list didn't load. Reload the page to try again.</p>
		{/snippet}
	</Skeleton>
</RoomShell>
