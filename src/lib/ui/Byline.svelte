<script lang="ts">
	import { handleName, knownHandle } from '#lib/atproto/names.svelte.ts';
	import { clock } from '#lib/data/clock.svelte.ts';
	import { timeAgo } from '#lib/data/text.ts';
	import type { Author } from '#lib/data/types.ts';
	import PeekButton from '#lib/directory/PeekButton.svelte';

	/**
	 * Who wrote something and how long ago, in one line. The name opens
	 * their card (src/lib/directory/Peek.svelte), except where the byline is
	 * inside a link to what they wrote (`peek` false): there a press on the
	 * name goes where the link goes. With `handle`, as in the chat and the
	 * list of redth.at posts, they are named by their handle rather than the
	 * name they go by. With `both`, as in an open redth.at post, the handle
	 * comes after the name, unless it is all there is to call them.
	 */
	let {
		by,
		at,
		peek = true,
		handle = false,
		both = false
	}: { by: Author; at: number; peek?: boolean; handle?: boolean; both?: boolean } = $props();

	const shown = $derived(handle ? handleName(by.id) : by.name);
	/** The handle to put after the name; none where it is what the name already says. */
	const after = $derived.by(() => {
		const its = both ? knownHandle(by.id) : null;
		return its === shown ? null : its;
	});
</script>

{#snippet when()}
	<time class="mono" datetime={new Date(at).toISOString()} title={new Date(at).toLocaleString()}>
		{timeAgo(at, clock.now)}
	</time>
{/snippet}

<span class="byline">
	{#if peek}
		<PeekButton did={by.id} name={by.name}><strong>{shown}</strong></PeekButton>
	{:else}
		<strong>{shown}</strong>
	{/if}
	{#if after}
		<span class="rest"><span class="handle" title="@{after}">@{after}</span>{@render when()}</span>
	{:else}
		{@render when()}
	{/if}
</span>

<style>
	.byline {
		display: inline-flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 8px;
		min-width: 0;
		font-size: 0.9rem;
		/* A handle has no spaces to break at, and may be longer than a phone is wide. */
		overflow-wrap: anywhere;
	}

	/*
	 * The handle and the time go together, beside the name or, on a phone, under it, and the time
	 * goes under the handle only where there isn't room for both. A handle longer than the line is
	 * cut short; the card the name opens has the whole of it.
	 */
	.rest {
		display: inline-flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 8px;
		min-width: 0;
		max-width: 100%;
	}

	.handle {
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--text-secondary);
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
