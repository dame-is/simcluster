<script lang="ts">
	import DirectoryList from '#lib/directory/DirectoryList.svelte';
	import { loadDirectory } from '#lib/directory/load.ts';
	import { roomById } from '#lib/rooms.ts';
	import RoomShell from '#lib/ui/RoomShell.svelte';

	const room = roomById('directory')!;
</script>

<!-- The list is read once the room lets you in (loadDirectory keeps it for the visit). -->
<RoomShell {room}>
	{#await loadDirectory()}
		<p class="muted">Reading the list…</p>
	{:then directory}
		<DirectoryList {directory} />
	{:catch}
		<p>The list didn't load. Reload the page to try again.</p>
	{/await}
</RoomShell>
