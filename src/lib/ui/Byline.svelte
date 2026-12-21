<script lang="ts">
	import { clock } from '#lib/data/clock.svelte.ts';
	import { timeAgo } from '#lib/data/text.ts';
	import type { Author } from '#lib/data/types.ts';
	import PeekButton from '#lib/directory/PeekButton.svelte';

	/**
	 * Who wrote something and how long ago, in one line. The name opens
	 * their card (src/lib/directory/Peek.svelte), except where the byline is
	 * inside a link to what they wrote (`peek` false): there a press on the
	 * name goes where the link goes.
	 */
	let { by, at, peek = true }: { by: Author; at: number; peek?: boolean } = $props();
</script>

<span class="byline">
	{#if peek}
		<PeekButton did={by.id} name={by.name}><strong>{by.name}</strong></PeekButton>
	{:else}
		<strong>{by.name}</strong>
	{/if}
	<time class="mono" datetime={new Date(at).toISOString()} title={new Date(at).toLocaleString()}>
		{timeAgo(at, clock.now)}
	</time>
</span>

<style>
	.byline {
		display: inline-flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 8px;
		font-size: 0.9rem;
	}

	time {
		color: var(--text-tertiary);
	}
</style>
