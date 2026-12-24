<script lang="ts">
	import DirectoryList, { bones } from '#lib/directory/DirectoryList.svelte';
	import { loadDirectory, loadGround } from '#lib/directory/load.ts';
	import { roomById } from '#lib/rooms.ts';
	import RoomShell from '#lib/ui/RoomShell.svelte';
	import Skeleton from '#lib/ui/Skeleton.svelte';

	const room = roomById('directory')!;

	/**
	 * The list, with the ground of the small map over it asked for in the same
	 * breath: a worker then works the ground out while the list is drawn.
	 */
	function list() {
		void loadGround();
		return loadDirectory();
	}
</script>

<!-- The list is read once the room lets you in (loadDirectory keeps it for the visit). -->
<RoomShell {room}>
	<Skeleton of={list()} label="Reading the list…" {bones}>
		{#snippet children(directory)}
			<DirectoryList {directory} />
		{/snippet}
		{#snippet failed()}
			<p>The list didn't load. Reload the page to try again.</p>
		{/snippet}
	</Skeleton>
</RoomShell>
