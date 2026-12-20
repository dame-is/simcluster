<script lang="ts">
	import { page } from '$app/state';
	import FeedRoom from '#lib/feed/FeedRoom.svelte';
	import { uriFromKey } from '#lib/feed/links.ts';
	import { roomById } from '#lib/rooms.ts';
	import RoomShell from '#lib/ui/RoomShell.svelte';

	const room = roomById('feed')!;

	// The post that is open is in the address, so a thread can be linked to.
	const post = $derived(uriFromKey(page.url.searchParams.get('post')));
</script>

<RoomShell {room} title={post ? 'A post' : room.name}>
	<FeedRoom {post} />
</RoomShell>
