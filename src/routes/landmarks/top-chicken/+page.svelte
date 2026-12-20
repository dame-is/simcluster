<script lang="ts">
	import { loadTopChicken } from '#lib/landmarks/live.ts';
	import TopChickenRoom from '#lib/landmarks/TopChickenRoom.svelte';
	import { roomById, SUBROOMS } from '#lib/rooms.ts';
	import RoomShell from '#lib/ui/RoomShell.svelte';

	const room = roomById('landmarks')!;
	const sub = SUBROOMS.find((s) => s.id === 'top-chicken')!;
	let tries = $state(0);
	const reading = $derived.by(() => {
		void tries; // read here so that Try again asks once more
		return loadTopChicken();
	});
</script>

<RoomShell {room} {sub}>
	{#await reading}
		<p class="muted">Reading the crowns…</p>
	{:then file}
		<TopChickenRoom {file} />
	{:catch error}
		<p>{error instanceof Error ? error.message : 'The crowns didn’t load.'}</p>
		<button type="button" class="btn" data-size="small" onclick={() => tries++}>Try again</button>
	{/await}
</RoomShell>
