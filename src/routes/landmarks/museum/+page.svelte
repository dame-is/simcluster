<script lang="ts">
	import { loadMuseum } from '#lib/landmarks/live.ts';
	import MuseumRoom from '#lib/landmarks/MuseumRoom.svelte';
	import RoomBones from '#lib/landmarks/RoomBones.svelte';
	import { roomById, SUBROOMS } from '#lib/rooms.ts';
	import RoomShell from '#lib/ui/RoomShell.svelte';
	import Skeleton from '#lib/ui/Skeleton.svelte';

	const room = roomById('landmarks')!;
	const sub = SUBROOMS.find((s) => s.id === 'museum')!;
	let tries = $state(0);
	const reading = $derived.by(() => {
		void tries; // read here so that Try again asks once more
		return loadMuseum();
	});
</script>

<RoomShell {room} {sub}>
	<Skeleton of={reading} label="Opening the museum…">
		{#snippet bones()}<RoomBones />{/snippet}
		{#snippet children(file)}
			<MuseumRoom {file} />
		{/snippet}
		{#snippet failed(error)}
			<p>{error instanceof Error ? error.message : 'The museum didn’t load.'}</p>
			<button type="button" class="btn" data-size="small" onclick={() => tries++}>Try again</button>
		{/snippet}
	</Skeleton>
</RoomShell>
