<script lang="ts">
	import { loadTopChicken, type Live } from '#lib/landmarks/live.ts';
	import RoomBones from '#lib/landmarks/RoomBones.svelte';
	import type { TopChickenFile } from '#lib/landmarks/topChicken.ts';
	import TopChickenRoom from '#lib/landmarks/TopChickenRoom.svelte';
	import { roomById, SUBROOMS } from '#lib/rooms.ts';
	import RoomShell from '#lib/ui/RoomShell.svelte';
	import Skeleton from '#lib/ui/Skeleton.svelte';

	const room = roomById('landmarks')!;
	const sub = SUBROOMS.find((s) => s.id === 'top-chicken')!;
	let tries = $state(0);
	const reading = $derived.by(() => {
		void tries; // read here so that Try again asks once more
		return loadTopChicken();
	});
	let topped = $state.raw<Live<TopChickenFile>>();
	$effect(() => {
		reading.topped.then(
			(file) => (topped = file),
			() => {}
		);
	});
</script>

<RoomShell {room} {sub}>
	<Skeleton of={reading.saved} label="Reading the crowns…">
		{#snippet bones()}<RoomBones />{/snippet}
		{#snippet children(saved)}
			<TopChickenRoom file={topped ?? saved} />
		{/snippet}
		{#snippet failed(error)}
			<p>{error instanceof Error ? error.message : 'The crowns didn’t load.'}</p>
			<button type="button" class="btn" data-size="small" onclick={() => tries++}>Try again</button>
		{/snippet}
	</Skeleton>
</RoomShell>
