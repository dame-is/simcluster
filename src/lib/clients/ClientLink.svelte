<script lang="ts">
	import type { Snippet } from 'svelte';
	import { client } from './client.svelte.ts';

	/**
	 * A link to a Bluesky profile or post, sent to the app the visitor reads
	 * Bluesky with. Any other bsky.app link (a starter pack, a feed) goes
	 * where it points, since the apps have no address for those that can be
	 * worked out (./clients.ts).
	 */
	let { href, children }: { href: string; children: Snippet } = $props();
</script>

<a href={client.link(href)} rel="noopener noreferrer">{@render children()}</a>
