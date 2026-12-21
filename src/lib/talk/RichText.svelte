<script lang="ts">
	import { nameOf } from '#lib/atproto/names.svelte.ts';
	import { client } from '#lib/clients/client.svelte.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { opens } from '#lib/directory/peek.svelte.ts';
	import { facetPieces, pieces, type RichFacet } from './richtext.ts';
	import { people } from './people.svelte.ts';
	import SpotLink from './SpotLink.svelte';
	import { homes } from './spots.ts';

	/**
	 * A line of chat's or a forum post's words, with its links made links
	 * and its mentions of members marked (./richtext.ts). A mention opens the
	 * member's card (src/lib/directory/Peek.svelte), which goes on to their
	 * page in the Directory or their profile in the app the visitor reads
	 * Bluesky with. It is still a link to that profile (src/lib/clients), so
	 * a press with a modifier key or the middle button opens it in a new tab
	 * as before. A mention of you stands out a little more. In
	 * the chat (`summons`), `@@handle` is a call to it, marked more strongly
	 * still.
	 *
	 * A link to somewhere else opens in a new tab, so following one from the
	 * chat doesn't leave it (or stop the little player); one to this site
	 * stays in the tab. A link to a place on this site (a room, a thread, a
	 * line in the chat) is a spot, drawn in that room's colour and named by
	 * what is there (./SpotLink.svelte). Links are marked as written by a
	 * member (`ugc`).
	 *
	 * Words from another app that marks its links and mentions in the record
	 * (`facets`, as redth.at's posts do) are shown as those say instead
	 * (./richtext.ts); without any, they are found in the words as here.
	 */
	let {
		text,
		facets = [],
		summons = false,
		class: extra = ''
	}: {
		text: string;
		facets?: readonly RichFacet[];
		summons?: boolean;
		class?: string;
	} = $props();

	const parts = $derived(
		facets.length
			? facetPieces(text, facets, { homes: homes() })
			: pieces(text, people.byHandle, { summons, homes: homes() })
	);

	/** Whether an address is somewhere other than this site. */
	function away(href: string): boolean {
		if (typeof location === 'undefined') return true;
		try {
			return new URL(href, location.href).origin !== location.origin;
		} catch {
			return true;
		}
	}
</script>

<p class="text {extra}">
	{#each parts as part, i (i)}
		{#if part.kind === 'spot'}
			<SpotLink spot={part.spot} href={part.href} text={part.text} />
		{:else if part.kind === 'link'}
			{#if away(part.href)}
				<a class="link" href={part.href} target="_blank" rel="noopener noreferrer nofollow ugc">
					{part.text}
				</a>
			{:else}
				<a class="link" href={part.href} rel="nofollow ugc">{part.text}</a>
			{/if}
		{:else if part.kind === 'mention'}
			<a
				class="mention"
				href={client.profile(part.did)}
				rel="noopener noreferrer"
				aria-haspopup="dialog"
				data-peek
				{@attach opens(part.did, nameOf(part.did))}
				title={part.summon ? `${nameOf(part.did)}, called to the chat` : nameOf(part.did)}
				data-you={part.did === store.me?.id || undefined}
				data-summon={part.summon || undefined}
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

	/* A call to the chat: outlined in the room's ink, and filled with it when it is you. */
	.mention[data-summon] {
		padding: 0 3px;
		color: var(--text-primary);
		border: 1px solid var(--room, var(--text-accent));
	}

	.mention[data-summon][data-you] {
		color: var(--on-room, var(--text-primary));
		background: var(--room, var(--text-accent));
	}
</style>
