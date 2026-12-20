<script lang="ts">
	import { account } from '#lib/atproto/account.svelte.ts';
	import Avatar from '#lib/directory/Avatar.svelte';
	import { clock } from '#lib/data/clock.svelte.ts';
	import { hostOf, timeAgo } from '#lib/data/text.ts';
	import PostEmbed from './PostEmbed.svelte';
	import { blueskyPost, postHref } from './links.ts';
	import { decide } from './moderation.ts';
	import { overlay } from './overlay.svelte.ts';
	import { webLink } from './richtext.ts';
	import type { EmbeddedRecord, EmbedView, MediaView } from './types.ts';

	/**
	 * What a post carries besides its words: pictures, a video, a link card,
	 * a quoted post, or a feed or list. Labelled pictures are covered until
	 * someone chooses to see them. Inside a quoted post, quotes go no deeper.
	 */
	let {
		embed,
		cover = null,
		canShow = true,
		nested = false
	}: {
		embed: EmbedView;
		/** What the cover over the pictures says, when they are labelled. */
		cover?: string | null;
		canShow?: boolean;
		nested?: boolean;
	} = $props();

	let lifted = $state(false);
	let playing = $state(false);

	const media = $derived<MediaView | null>(
		embed.$type === 'app.bsky.embed.recordWithMedia#view'
			? embed.media
			: embed.$type === 'app.bsky.embed.record#view'
				? null
				: embed
	);
	const record = $derived<EmbeddedRecord | null>(
		embed.$type === 'app.bsky.embed.record#view'
			? embed.record
			: embed.$type === 'app.bsky.embed.recordWithMedia#view'
				? embed.record.record
				: null
	);

	/** Whether this browser plays the HLS streams Bluesky serves video as, without a library. */
	const hls =
		typeof document !== 'undefined' &&
		document.createElement('video').canPlayType('application/vnd.apple.mpegurl') !== '';

	const ratio = (r?: { width: number; height: number }) =>
		r && r.width > 0 && r.height > 0 ? `${r.width} / ${r.height}` : undefined;

	const quoted = $derived(record?.$type === 'app.bsky.embed.record#viewRecord' ? record : null);
	const quoteSays = $derived(quoted ? decide(quoted, account.status === 'in') : null);
</script>

{#if media}
	<div class="media" data-nested={nested || undefined}>
		{#if cover && !lifted}
			<div class="cover">
				<p class="mono">{cover}</p>
				{#if canShow}
					<button class="btn" data-size="small" type="button" onclick={() => (lifted = true)}>
						Show
					</button>
				{:else}
					<p class="small muted">Hidden for people who are signed out, as on Bluesky.</p>
				{/if}
			</div>
		{:else if media.$type === 'app.bsky.embed.images#view'}
			{const images = $derived(media.images.slice(0, 4))}
			<div class="images" data-count={images.length}>
				{#each images as image, i (image.fullsize + i)}
					<button
						class="image"
						type="button"
						style:aspect-ratio={images.length === 1 ? ratio(image.aspectRatio) : undefined}
						onclick={() => overlay.show(images, i)}
					>
						<img
							src={image.thumb}
							alt={image.alt}
							loading="lazy"
							decoding="async"
							width={image.aspectRatio?.width}
							height={image.aspectRatio?.height}
						/>
						{#if image.alt}<span class="alt mono" aria-hidden="true">ALT</span>{/if}
						<span class="sr-only">See the picture larger</span>
					</button>
				{/each}
			</div>
		{:else if media.$type === 'app.bsky.embed.video#view'}
			<div class="video" style:aspect-ratio={ratio(media.aspectRatio) ?? '16 / 9'}>
				{#if playing && hls}
					<!-- svelte-ignore a11y_media_has_caption -->
					<video
						src={media.playlist}
						poster={media.thumbnail}
						controls
						autoplay
						playsinline
						aria-label={media.alt || 'Video'}
					></video>
				{:else}
					{#if media.thumbnail}<img
							src={media.thumbnail}
							alt={media.alt ?? ''}
							loading="lazy"
						/>{/if}
					{#if hls}
						<button class="play" type="button" onclick={() => (playing = true)}>
							<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
								<path d="M8 5.5v13l10.5-6.5z" fill="currentColor" />
							</svg>
							<span class="sr-only">Play the video</span>
						</button>
					{:else}
						<span class="play" aria-hidden="true">
							<svg viewBox="0 0 24 24" width="22" height="22">
								<path d="M8 5.5v13l10.5-6.5z" fill="currentColor" />
							</svg>
						</span>
						<p class="watch mono">Video plays on Bluesky</p>
					{/if}
				{/if}
			</div>
		{:else if media.$type === 'app.bsky.embed.external#view'}
			{const url = $derived(webLink(media.external.uri))}
			{#if url}
				<a class="external" href={url} rel="noopener noreferrer nofollow ugc" target="_blank">
					{#if media.external.thumb && !nested}
						<img src={media.external.thumb} alt="" loading="lazy" decoding="async" />
					{/if}
					<span class="ext-text">
						<span class="ext-host mono">{hostOf(url)}</span>
						{#if media.external.title}<strong>{media.external.title}</strong>{/if}
						{#if media.external.description && !nested}
							<span class="ext-about">{media.external.description}</span>
						{/if}
					</span>
				</a>
			{/if}
		{/if}
	</div>
{/if}

{#if record && !nested}
	{#if quoted && quoteSays}
		{#if quoteSays.hide}
			<p class="gone small">
				A quoted post that isn’t shown here{account.status === 'in'
					? ''
					: ': its account asks not to be shown to people who are signed out'}.
			</p>
		{:else}
			<a class="quote" href={postHref(quoted.uri)}>
				<span class="q-by">
					<Avatar
						did={quoted.author.did}
						name={quoted.author.displayName || quoted.author.handle}
						src={quoted.author.avatar}
						size={20}
					/>
					<strong>{quoted.author.displayName?.trim() || quoted.author.handle}</strong>
					<span class="mono q-handle">@{quoted.author.handle}</span>
					<time class="mono q-time" datetime={quoted.indexedAt}>
						{timeAgo(Date.parse(quoted.value.createdAt) || Date.parse(quoted.indexedAt), clock.now)}
					</time>
				</span>
				{#if quoteSays.cover}
					<span class="small muted">{quoteSays.cover}</span>
				{:else}
					{#if quoted.value.text}
						<!-- Plain words: the whole frame is a link to the post, and links can't sit inside links. -->
						<span class="q-text">{quoted.value.text}</span>
					{/if}
				{/if}
			</a>
			{#if !quoteSays.cover && quoted.embeds?.[0]}
				<div class="q-media">
					<PostEmbed
						embed={quoted.embeds[0]}
						cover={quoteSays.media}
						canShow={quoteSays.canShowMedia}
						nested
					/>
				</div>
			{/if}
		{/if}
	{:else if record.$type === 'app.bsky.feed.defs#generatorView'}
		<a
			class="quote kind"
			href="https://bsky.app/profile/{record.creator.did}/feed/{record.uri.split('/').pop()}"
			rel="noopener noreferrer"
			target="_blank"
		>
			<span class="mono q-handle">A feed by @{record.creator.handle}</span>
			<strong>{record.displayName}</strong>
		</a>
	{:else if record.$type === 'app.bsky.graph.defs#listView'}
		<a
			class="quote kind"
			href="https://bsky.app/profile/{record.creator.did}/lists/{record.uri.split('/').pop()}"
			rel="noopener noreferrer"
			target="_blank"
		>
			<span class="mono q-handle">A list by @{record.creator.handle}</span>
			<strong>{record.name}</strong>
		</a>
	{:else if record.$type === 'app.bsky.graph.defs#starterPackViewBasic'}
		<a
			class="quote kind"
			href="https://bsky.app/starter-pack/{record.creator.did}/{record.uri.split('/').pop()}"
			rel="noopener noreferrer"
			target="_blank"
		>
			<span class="mono q-handle">A starter pack by @{record.creator.handle}</span>
			<strong>{record.record.name ?? 'Starter pack'}</strong>
		</a>
	{:else if record.$type === 'app.bsky.embed.record#viewBlocked'}
		<p class="gone small">A quoted post from an account blocked one way or the other.</p>
	{:else if record.$type === 'app.bsky.embed.record#viewDetached'}
		<p class="gone small">Its author took this quote off their post.</p>
	{:else if record.$type === 'app.bsky.embed.record#viewNotFound'}
		<p class="gone small">A quoted post that has since been deleted.</p>
	{:else if 'uri' in record}
		<a class="gone small" href={blueskyPost(record.uri)} rel="noopener noreferrer" target="_blank">
			Something quoted that opens on Bluesky
		</a>
	{/if}
{/if}

<style>
	.media {
		margin-top: 10px;
	}

	.media[data-nested] {
		margin-top: 0;
	}

	.cover {
		display: grid;
		gap: 8px;
		justify-items: start;
		padding: 16px;
		background: var(--surface-subtle);
		background-image: repeating-linear-gradient(
			-45deg,
			transparent 0 10px,
			var(--border-subtle) 10px 11px
		);
		border: var(--edge) solid var(--border-medium);
		border-radius: var(--radius-card);
	}

	.cover .mono {
		font-weight: 600;
		color: var(--text-secondary);
	}

	.images {
		display: grid;
		gap: 4px;
		overflow: hidden;
		border-radius: var(--radius-card);
	}

	.images[data-count='2'] {
		grid-template-columns: 1fr 1fr;
		aspect-ratio: 2 / 1;
	}

	.images[data-count='3'] {
		grid-template-columns: 1fr 1fr;
		grid-template-rows: 1fr 1fr;
		aspect-ratio: 3 / 2;
	}

	.images[data-count='3'] .image:first-child {
		grid-row: 1 / 3;
	}

	.images[data-count='4'] {
		grid-template-columns: 1fr 1fr;
		grid-template-rows: 1fr 1fr;
		aspect-ratio: 3 / 2;
	}

	.image {
		position: relative;
		display: block;
		min-width: 0;
		min-height: 0;
		padding: 0;
		overflow: hidden;
		cursor: zoom-in;
		background: var(--bg-tertiary);
		border: 0;
	}

	.images[data-count='1'] .image {
		max-height: 520px;
		border: var(--edge) solid var(--border-subtle);
		border-radius: var(--radius-card);
	}

	.image img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
	}

	.media[data-nested] .images[data-count='1'] .image {
		max-height: 280px;
	}

	.alt {
		position: absolute;
		bottom: 6px;
		left: 6px;
		padding: 2px 5px;
		font-size: calc(0.66rem * var(--mono-scale));
		font-weight: 700;
		color: var(--text-on-accent);
		background: color-mix(in srgb, var(--fill-primary) 78%, transparent);
		border-radius: 2px;
	}

	.video {
		position: relative;
		display: grid;
		place-items: center;
		max-height: 520px;
		overflow: hidden;
		background: var(--fill-primary);
		border-radius: var(--radius-card);
	}

	.video img,
	.video video {
		grid-area: 1 / 1;
		width: 100%;
		height: 100%;
		object-fit: contain;
	}

	.play {
		grid-area: 1 / 1;
		display: grid;
		place-items: center;
		width: 52px;
		height: 52px;
		padding: 0 0 0 3px;
		color: var(--text-on-accent);
		cursor: pointer;
		background: color-mix(in srgb, var(--fill-primary) 80%, transparent);
		border: 2px solid var(--text-on-accent);
		border-radius: 50%;
	}

	.watch {
		position: absolute;
		bottom: 8px;
		left: 8px;
		padding: 2px 6px;
		font-size: calc(0.72rem * var(--mono-scale));
		color: var(--text-on-accent);
		background: color-mix(in srgb, var(--fill-primary) 80%, transparent);
		border-radius: 2px;
	}

	.external {
		display: grid;
		overflow: hidden;
		color: inherit;
		text-decoration: none;
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-medium);
		border-radius: var(--radius-card);
	}

	.external:hover {
		color: inherit;
		border-color: var(--border-strong);
	}

	.external img {
		display: block;
		width: 100%;
		aspect-ratio: 1.91 / 1;
		object-fit: cover;
		background: var(--bg-tertiary);
		border-bottom: 1px solid var(--border-subtle);
	}

	.ext-text {
		display: grid;
		gap: 3px;
		padding: 10px 12px 12px;
	}

	.ext-host {
		font-size: calc(0.76rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	.ext-text strong {
		display: -webkit-box;
		overflow: hidden;
		font-size: 0.95rem;
		line-height: 1.3;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
	}

	.ext-about {
		display: -webkit-box;
		overflow: hidden;
		font-size: 0.88rem;
		line-height: 1.4;
		color: var(--text-secondary);
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
	}

	.quote {
		display: grid;
		gap: 6px;
		margin-top: 10px;
		padding: 10px 12px;
		color: inherit;
		text-decoration: none;
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-medium);
		border-radius: var(--radius-card);
	}

	.quote:hover {
		color: inherit;
		border-color: var(--border-strong);
	}

	/* A quoted post's own pictures sit under its words, inside the same frame. */
	.quote:has(+ .q-media) {
		border-bottom: 0;
		border-radius: var(--radius-card) var(--radius-card) 0 0;
	}

	.q-media {
		padding: 0 12px 12px;
		border: var(--edge) solid var(--border-medium);
		border-top: 0;
		border-radius: 0 0 var(--radius-card) var(--radius-card);
	}

	.q-by {
		display: flex;
		gap: 6px;
		align-items: center;
		min-width: 0;
		font-size: 0.88rem;
	}

	.q-by strong {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.q-handle,
	.q-time {
		overflow: hidden;
		font-size: calc(0.78rem * var(--mono-scale));
		color: var(--text-tertiary);
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.q-time {
		flex: none;
		margin-left: auto;
	}

	.q-text {
		display: -webkit-box;
		overflow: hidden;
		font-size: 0.94rem;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
		-webkit-line-clamp: 8;
		line-clamp: 8;
		-webkit-box-orient: vertical;
	}

	.kind strong {
		font-size: 0.95rem;
	}

	.gone {
		display: block;
		margin-top: 10px;
		padding: 10px 12px;
		color: var(--text-tertiary);
		background: var(--surface-subtle);
		border: 1px dashed var(--border-medium);
		border-radius: var(--radius-card);
	}
</style>
