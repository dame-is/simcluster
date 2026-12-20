<script lang="ts">
	import { loadTopChicken } from '#lib/landmarks/live.ts';
	import RoomBones from '#lib/landmarks/RoomBones.svelte';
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
</script>

<RoomShell {room} {sub}>
	<Skeleton of={reading} label="Reading the crowns…">
		{#snippet bones()}<RoomBones />{/snippet}
		{#snippet children(file)}
			<TopChickenRoom {file} />
		{/snippet}
		{#snippet failed(error)}
			<p>{error instanceof Error ? error.message : 'The crowns didn’t load.'}</p>
			<button type="button" class="btn" data-size="small" onclick={() => tries++}>Try again</button>
		{/snippet}
	</Skeleton>
</RoomShell>
