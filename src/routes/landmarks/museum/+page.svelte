<script lang="ts">
	import { loadMuseum, type Live } from '#lib/landmarks/live.ts';
	import type { MuseumFile } from '#lib/landmarks/museum.ts';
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
	let topped = $state.raw<Live<MuseumFile>>();
	$effect(() => {
		reading.topped.then(
			(file) => (topped = file),
			() => {}
		);
	});
</script>

<RoomShell {room} {sub}>
	<Skeleton of={reading.saved} label="Opening the museum…">
		{#snippet bones()}<RoomBones />{/snippet}
		{#snippet children(saved)}
			<MuseumRoom file={topped ?? saved} />
		{/snippet}
		{#snippet failed(error)}
			<p>{error instanceof Error ? error.message : 'The museum didn’t load.'}</p>
			<button type="button" class="btn" data-size="small" onclick={() => tries++}>Try again</button>
		{/snippet}
	</Skeleton>
</RoomShell>
