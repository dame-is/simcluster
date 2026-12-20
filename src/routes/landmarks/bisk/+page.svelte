<script lang="ts">
	import BiskRoom from '#lib/landmarks/BiskRoom.svelte';
	import RoomBones from '#lib/landmarks/RoomBones.svelte';
	import { loadBisk } from '#lib/landmarks/live.ts';
	import { roomById, SUBROOMS } from '#lib/rooms.ts';
	import RoomShell from '#lib/ui/RoomShell.svelte';
	import Skeleton from '#lib/ui/Skeleton.svelte';

	const room = roomById('landmarks')!;
	const sub = SUBROOMS.find((s) => s.id === 'bisk')!;
	let tries = $state(0);
	const reading = $derived.by(() => {
		void tries; // read here so that Try again asks once more
		return loadBisk();
	});
</script>

<RoomShell {room} {sub}>
	<Skeleton of={reading} label="Reading the bot’s records…">
		{#snippet bones()}<RoomBones />{/snippet}
		{#snippet children(file)}
			<BiskRoom {file} />
		{/snippet}
		{#snippet failed(error)}
			<p>{error instanceof Error ? error.message : 'The bot’s records didn’t load.'}</p>
			<button type="button" class="btn" data-size="small" onclick={() => tries++}>Try again</button>
		{/snippet}
	</Skeleton>
</RoomShell>
