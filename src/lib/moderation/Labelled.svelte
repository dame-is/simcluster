<script lang="ts">
	import type { Snippet } from 'svelte';
	import { aboutOf, type Gist } from '#lib/atproto/moderation.ts';
	import Whose from './Whose.svelte';

	/**
	 * One thing the group has hidden or pinned in the rooms, as a row in the
	 * back room (src/routes/backroom): whose it is and what it is
	 * (./Whose.svelte), the start of what it says, a line for when, and what
	 * can be done about it (the row's children), beside all that or, on a
	 * phone, under it. `gist` is what the rooms still have of it. Without one
	 * the row says so, and names whose it was from its address. With `link`
	 * what it is leads to where it is, which is no use for something hidden.
	 */
	let {
		uri,
		gist,
		when,
		link = false,
		children
	}: {
		uri: string;
		gist: Gist | null;
		when: string;
		link?: boolean;
		children?: Snippet;
	} = $props();

	const about = $derived(aboutOf(uri));
	const by = $derived(
		gist?.by ?? (about.kind === 'room' || about.kind === 'pool' ? about.repo : null)
	);
</script>

<li class="labelled">
	<div class="about">
		<Whose
			{by}
			what={gist?.what ?? 'Something the rooms no longer have'}
			href={link ? gist?.href : null}
		/>
		{#if gist?.says}<blockquote>{gist.says}</blockquote>{/if}
		<p class="when mono">{when}</p>
	</div>
	{#if children}
		<div class="act">{@render children()}</div>
	{/if}
</li>

<style>
	.labelled {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: 10px 16px;
		align-items: start;
		padding: 14px 0;
		border-top: 1px solid var(--border-subtle);
	}

	.labelled:first-child {
		padding-top: 0;
		border-top: 0;
	}

	.labelled:last-child {
		padding-bottom: 0;
	}

	.about {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 8px;
		min-width: 0;
	}

	blockquote {
		margin: 0;
		padding-left: 12px;
		font-size: 0.94rem;
		border-left: 3px solid var(--border-medium);
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}

	.when {
		font-size: calc(0.86rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	/* With nothing to be done about it, there is no gap left where the button would be. */
	.act:empty {
		display: none;
	}

	/* A phone has no room beside the words: what can be done goes under them. */
	@media (max-width: 760px) {
		.labelled {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
