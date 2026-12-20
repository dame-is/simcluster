<script lang="ts">
	import { resolve } from '$app/paths';
	import { feed } from './feed.svelte.ts';
	import { segments } from './richtext.ts';
	import type { Facet } from './types.ts';

	/**
	 * A post's words, with its links, mentions and tags made into links. A
	 * mention of someone in the cluster opens their page in the Directory;
	 * anyone else, and every tag, opens on Bluesky.
	 */
	let { text, facets }: { text: string; facets?: Facet[] } = $props();

	const parts = $derived(segments(text, facets));
	const mentionHref = (did: string) => {
		const member = feed.member(did);
		return member
			? resolve('/directory/[account]', { account: member.slug })
			: `https://bsky.app/profile/${did}`;
	};
</script>

<!-- Kept on one line: the text keeps its own line breaks. -->
{#each parts as part, i (i)}{#if part.kind === 'link'}<a
			href={part.url}
			rel="noopener noreferrer nofollow ugc"
			target="_blank"
		>
			{part.text}
		</a>{:else if part.kind === 'mention'}<a href={mentionHref(part.did)}>
			{part.text}
		</a>{:else if part.kind === 'tag'}<a
			href="https://bsky.app/hashtag/{encodeURIComponent(part.tag)}"
			rel="noopener noreferrer"
			target="_blank"
		>
			{part.text}
		</a>{:else}{part.text}{/if}{/each}
