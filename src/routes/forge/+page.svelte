<script lang="ts">
	import { page } from '$app/state';
	import ForgeRoom from '#lib/forge/ForgeRoom.svelte';
	import { titleOf, whereOf } from '#lib/forge/where.ts';
	import { roomById } from '#lib/rooms.ts';
	import RoomShell from '#lib/ui/RoomShell.svelte';

	const room = roomById('forge')!;
	const where = $derived(whereOf(page.url.searchParams));
</script>

<RoomShell {room} title={titleOf(where)}>
	<ForgeRoom {where} />
</RoomShell>
