<script lang="ts">
	import DirectoryList, { bones } from '#lib/directory/DirectoryList.svelte';
	import { loadDirectory } from '#lib/directory/load.ts';
	import { roomById } from '#lib/rooms.ts';
	import RoomShell from '#lib/ui/RoomShell.svelte';
	import Skeleton from '#lib/ui/Skeleton.svelte';

	const room = roomById('directory')!;
</script>

<!-- The list is read once the room lets you in (loadDirectory keeps it for the visit). -->
<RoomShell {room}>
	<Skeleton of={loadDirectory()} label="Reading the list…" {bones}>
		{#snippet children(directory)}
			<DirectoryList {directory} />
		{/snippet}
		{#snippet failed()}
			<p>The list didn't load. Reload the page to try again.</p>
		{/snippet}
	</Skeleton>
</RoomShell>
