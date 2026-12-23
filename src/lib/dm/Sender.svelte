<script lang="ts">
	import { client } from '#lib/clients/client.svelte.ts';

	/** Who Bluesky messages come from, as a link to their profile (docs/messages.md). */
	let { from }: { from: string } = $props();
</script>

<a href={client.link(`https://bsky.app/profile/${from}`)} target="_blank" rel="noreferrer">
	@{from}
</a>
