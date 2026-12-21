<script lang="ts">
	import { handleName } from '#lib/atproto/names.svelte.ts';
	import { clock } from '#lib/data/clock.svelte.ts';
	import { timeAgo } from '#lib/data/text.ts';
	import type { Author } from '#lib/data/types.ts';
	import PeekButton from '#lib/directory/PeekButton.svelte';

	/**
	 * Who wrote something and how long ago, in one line. The name opens
	 * their card (src/lib/directory/Peek.svelte), except where the byline is
	 * inside a link to what they wrote (`peek` false): there a press on the
	 * name goes where the link goes. With `handle`, as in the chat and the
	 * redthat room, they are named by their handle rather than the name they
	 * go by.
	 */
	let {
		by,
		at,
		peek = true,
		handle = false
	}: { by: Author; at: number; peek?: boolean; handle?: boolean } = $props();

	const shown = $derived(handle ? handleName(by.id) : by.name);
</script>

<span class="byline">
	{#if peek}
		<PeekButton did={by.id} name={by.name}><strong>{shown}</strong></PeekButton>
	{:else}
		<strong>{shown}</strong>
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
		/* A handle has no spaces to break at, and may be longer than a phone is wide. */
		overflow-wrap: anywhere;
	}

	/*
	 * A space in the mono is as wide as a letter, which leaves the short words here ("1 h ago")
	 * further apart than they are long. Half of it is taken back.
	 */
	time {
		color: var(--text-tertiary);
		word-spacing: -0.3em;
	}
</style>
