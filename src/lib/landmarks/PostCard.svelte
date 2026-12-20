<script lang="ts">
	import { profiles, wantProfiles } from '#lib/directory/profiles.svelte.ts';
	import type { Members } from './directory.ts';
	import { fmt, recordLink, shortDate } from './format.ts';
	import {
		asksPrivacy,
		mediaOf,
		postFailed,
		posts,
		quoteOf,
		wantPosts,
		warning,
		type Shown
	} from './posts.svelte.ts';
	import Who from './Who.svelte';

	/**
	 * A Bluesky post, read live: who posted it, its words, its pictures, a
	 * video's still or a link card, and the post it quotes. A post that is
	 * gone says so; one whose author asks apps not to show them to signed-out
	 * visitors shows only a link; pictures Bluesky labels for adults stay
	 * hidden behind the link, as bsky.app hides them from signed-out visitors.
	 */
	let {
		uri,
		handle = '',
		members,
		big = false
	}: {
		uri: string;
		/** The author's handle as the landmark recorded it, for when the post can't be shown. */
		handle?: string;
		members?: Members;
		/** Full-size pictures, for a piece on its own. */
		big?: boolean;
	} = $props();

	$effect(() => wantPosts([uri]));
	const post = $derived(posts.get(uri));
	const link = $derived(recordLink(uri));
	const author = $derived(uri.split('/')[2]);
	$effect(() => wantProfiles([author]));
	const hidden = $derived(
		post ? asksPrivacy(post.author) : asksPrivacy(profiles.get(author) ?? undefined)
	);
	const media = $derived(post ? mediaOf(post) : null);
	const quote = $derived(post ? quoteOf(post) : null);
	const adult = $derived(post ? warning(post) : undefined);
</script>

{#snippet shown(media: Shown, small: boolean)}
	{#if media.kind === 'images'}
		<div class="images" data-count={Math.min(media.images.length, 4)}>
			{#each media.images.slice(0, 4) as image, i (i)}
				<img
					src={big && !small ? image.fullsize : image.thumb}
					alt={image.alt}
					loading="lazy"
					decoding="async"
					width={image.aspectRatio?.width}
					height={image.aspectRatio?.height}
				/>
			{/each}
		</div>
	{:else if media.kind === 'video'}
		<a class="video" href={link ?? undefined} rel="noopener noreferrer">
			{#if media.thumb}<img
					src={media.thumb}
					alt={media.alt}
					loading="lazy"
					decoding="async"
				/>{/if}
			<span class="play">Video: play it on Bluesky</span>
		</a>
	{:else}
		<a class="card-link" href={media.external.uri} rel="noopener noreferrer nofollow">
			{#if media.external.thumb && !small}
				<img src={media.external.thumb} alt="" loading="lazy" decoding="async" />
			{/if}
			<span class="card-text">
				<strong>{media.external.title || media.external.uri}</strong>
				<span class="mono host">
					{media.external.uri.replace(/^https?:\/\/(www\.)?/, '').split('/')[0]}
				</span>
			</span>
		</a>
	{/if}
{/snippet}

<article class={['post', { big }]}>
	{#if hidden}
		<p class="note">
			@{post?.author.handle || handle || 'This account'} asks apps not to show their posts to people who
			are signed out, and nobody signs in here.
			{#if link}<a href={link} rel="noopener noreferrer">Open it on Bluesky</a>{/if}
		</p>
	{:else if post === undefined && postFailed(uri)}
		<p class="note">
			The post didn’t load.
			<button class="link" type="button" onclick={() => wantPosts([uri])}>Try again</button>
		</p>
	{:else if post === undefined}
		<p class="note wait" aria-busy="true">Reading the post from Bluesky…</p>
	{:else if post === null}
		<p class="note">
			This post is gone from Bluesky: deleted, or its account is.
			{#if link}<a href={link} rel="noopener noreferrer">Try it on Bluesky</a>{/if}
		</p>
	{:else}
		<header class="by">
			<Who did={post.author.did} handle={post.author.handle} {members} size={big ? 36 : 28} />
			{#if post.record.createdAt}
				<a class="when mono" href={link ?? undefined} rel="noopener noreferrer">
					{shortDate(post.record.createdAt)}
				</a>
			{/if}
		</header>
		{#if post.record.text?.trim()}
			<p class="text">{post.record.text.trim()}</p>
		{/if}
		{#if media && adult}
			<p class="note">
				Pictures hidden: Bluesky labels this post “{adult}”.
				<a href={link ?? undefined} rel="noopener noreferrer">See it on Bluesky</a>
			</p>
		{:else if media}
			{@render shown(media, false)}
		{/if}
		{#if quote}
			<div class="quote">
				{#if asksPrivacy(quote.author)}
					<p class="note">A quoted post, from someone who asks not to be shown here.</p>
				{:else}
					<p class="quote-by mono">@{quote.author?.handle ?? ''}</p>
					{#if quote.text.trim()}<p class="text small">{quote.text.trim()}</p>{/if}
					{#if quote.media && !adult}{@render shown(quote.media, true)}{/if}
				{/if}
			</div>
		{/if}
		<footer class="foot">
			{#if post.likeCount}<span class="mono">{fmt(post.likeCount)} likes</span>{/if}
			{#if link}<a href={link} rel="noopener noreferrer">Open on Bluesky</a>{/if}
		</footer>
	{/if}
</article>

<style>
	.post {
		display: grid;
		gap: 12px;
		min-width: 0;
	}

	.by {
		display: flex;
		flex-wrap: wrap;
		gap: 6px 12px;
		align-items: center;
		justify-content: space-between;
		min-width: 0;
	}

	.when {
		font-size: calc(0.8rem * var(--mono-scale));
		color: var(--text-tertiary);
		text-decoration: none;
	}

	.when:hover {
		color: var(--text-primary);
		text-decoration: underline;
	}

	.text {
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}

	.big .text {
		font-size: 1.05rem;
		max-width: 62ch;
	}

	.note {
		font-size: 0.92rem;
		color: var(--text-tertiary);
	}

	.wait {
		min-height: 3lh;
	}

	.images {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 4px;
		overflow: hidden;
		border-radius: var(--radius-card);
	}

	.images[data-count='1'] {
		grid-template-columns: minmax(0, 1fr);
	}

	.images img {
		display: block;
		width: 100%;
		height: auto;
		max-height: 420px;
		object-fit: contain;
		background: var(--bg-secondary);
	}

	.big .images img {
		max-height: 72vh;
	}

	.images:not([data-count='1']) img {
		aspect-ratio: 1;
		object-fit: cover;
	}

	.video {
		position: relative;
		display: block;
		overflow: hidden;
		background: var(--bg-secondary);
		border-radius: var(--radius-card);
	}

	.video img {
		display: block;
		width: 100%;
		height: auto;
	}

	.play {
		position: absolute;
		bottom: 8px;
		left: 8px;
		padding: 4px 8px;
		font-size: 0.8rem;
		font-weight: 600;
		color: var(--text-primary);
		background: var(--bg-elevated);
		border-radius: var(--radius-control);
	}

	.card-link {
		display: grid;
		overflow: hidden;
		color: var(--text-primary);
		text-decoration: none;
		border: var(--edge) solid var(--border-medium);
		border-radius: var(--radius-card);
	}

	.card-link img {
		width: 100%;
		max-height: 280px;
		object-fit: cover;
	}

	.card-text {
		display: grid;
		gap: 2px;
		padding: 10px 12px;
		min-width: 0;
	}

	.card-text strong {
		overflow-wrap: anywhere;
	}

	.host {
		font-size: calc(0.78rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	.quote {
		display: grid;
		gap: 6px;
		padding: 10px 12px;
		border: var(--edge) solid var(--border-subtle);
		border-radius: var(--radius-card);
	}

	.quote-by {
		font-size: calc(0.8rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	.foot {
		display: flex;
		flex-wrap: wrap;
		gap: 6px 16px;
		align-items: baseline;
		font-size: 0.88rem;
		color: var(--text-tertiary);
	}

	.foot .mono {
		font-size: calc(0.86rem * var(--mono-scale));
	}

	.link {
		padding: 0;
		font: inherit;
		color: var(--text-accent);
		text-decoration: underline;
		text-underline-offset: 2px;
		cursor: pointer;
		background: none;
		border: 0;
	}
</style>
