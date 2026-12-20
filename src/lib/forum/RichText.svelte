<script lang="ts">
	import { nameOf } from '#lib/atproto/names.svelte.ts';
	import { client } from '#lib/clients/client.svelte.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { pieces } from './richtext.ts';
	import { people } from './ui.svelte.ts';

	/**
	 * A forum post's words, with its links made links and its mentions of
	 * members marked (./richtext.ts). A mention opens the member's profile
	 * in the app the visitor reads Bluesky with (src/lib/clients), and a
	 * mention of you stands out a little more. Links open in the same tab,
	 * as the Lab's do, and are marked as written by a member (`ugc`).
	 */
	let { text }: { text: string } = $props();

	const parts = $derived(pieces(text, people.byHandle));
</script>

<p class="text">
	{#each parts as part, i (i)}
		{#if part.kind === 'link'}
			<a class="link" href={part.href} rel="noopener noreferrer nofollow ugc">{part.text}</a>
		{:else if part.kind === 'mention'}
			<a
				class="mention"
				href={client.profile(part.did)}
				rel="noopener noreferrer"
				title={nameOf(part.did)}
				data-you={part.did === store.me?.id || undefined}
			>
				{part.text}
			</a>
		{:else}{part.text}{/if}
	{/each}
</p>

<style>
	.text {
		overflow-wrap: anywhere;
		white-space: pre-wrap;
	}

	.link {
		color: var(--text-accent);
		text-decoration: underline 1px;
		text-underline-offset: 3px;
	}

	.link:hover {
		text-decoration-thickness: 2px;
	}

	.mention {
		font-weight: 600;
		color: var(--text-accent);
		text-decoration: none;
		border-radius: 3px;
		box-decoration-break: clone;
		-webkit-box-decoration-break: clone;
	}

	.mention:hover {
		text-decoration: underline 1px;
		text-underline-offset: 3px;
	}

	/* You, mentioned: tinted, so it can be found in a long thread. */
	.mention[data-you] {
		padding: 0 2px;
		background: color-mix(in srgb, var(--text-accent) 14%, transparent);
	}
</style>
