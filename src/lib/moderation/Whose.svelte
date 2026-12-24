<script lang="ts">
	import type { Snippet } from 'svelte';
	import { knownHandle, nameOf } from '#lib/atproto/names.svelte.ts';
	import PeekButton from '#lib/directory/PeekButton.svelte';
	import Disc from '#lib/ui/Disc.svelte';

	/**
	 * Whose something is and what it is: the head of a report in the back
	 * room (./QueueItem.svelte) and of each thing the group has hidden or
	 * pinned (./Labelled.svelte). Their disc, then their name, which opens
	 * their card, with their handle after it; and under that what the thing
	 * is, as a link to where it is when it has a place of its own. `after`
	 * goes at the end of the name's line, for a tag that says how it stands.
	 * Something with nobody to name (`by` left out) has only what it is.
	 */
	let {
		by = null,
		what,
		href = null,
		after
	}: { by?: string | null; what: string; href?: string | null; after?: Snippet } = $props();

	const name = $derived(by ? nameOf(by) : '');
	/** Their handle, where it says more than the name does. */
	const handle = $derived.by(() => {
		const its = by ? knownHandle(by) : null;
		return its && its !== name ? its : null;
	});
</script>

<div class="whose" data-nobody={by ? undefined : ''}>
	{#if by}
		<Disc author={{ id: by, name }} size={32} />
	{/if}
	<div class="lines">
		{#if by || after}
			<p class="who">
				{#if by}
					<PeekButton did={by} {name}><strong>{name}</strong></PeekButton>
					{#if handle}<span class="handle mono" title="@{handle}">@{handle}</span>{/if}
				{/if}
				{@render after?.()}
			</p>
		{/if}
		<p class="what">
			{#if href}<a {href}>{what}</a>{:else}{what}{/if}
		</p>
	</div>
</div>

<style>
	.whose {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: 10px;
		align-items: start;
		min-width: 0;
	}

	.whose[data-nobody] {
		grid-template-columns: minmax(0, 1fr);
	}

	.lines {
		display: grid;
		gap: 1px;
		min-width: 0;
	}

	/* A name may be long, and a handle has no spaces to break at: the name wraps, and the handle is cut short. */
	.who {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 8px;
		min-width: 0;
		line-height: 1.3;
		overflow-wrap: anywhere;
	}

	.handle {
		max-width: 100%;
		overflow: hidden;
		font-size: calc(0.86rem * var(--mono-scale));
		color: var(--text-tertiary);
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.what {
		font-size: 0.86rem;
		color: var(--text-secondary);
		overflow-wrap: anywhere;
	}

	.what a {
		color: inherit;
	}

	@media (hover: hover) {
		.what a:hover {
			color: var(--text-primary);
		}
	}
</style>
