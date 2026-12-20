<script lang="ts">
	import { hostOf } from '#lib/data/text.ts';
	import { type Hung, type MuseumFile, shownUri } from './museum.ts';
	import { asksPrivacy, coverOf, posts, warning } from './posts.svelte.ts';

	/**
	 * A piece on a gallery wall: its picture, or its first words when it has
	 * none, and who made it. It opens the piece on its plinth. The post is
	 * read by the wall, which asks for all of its pieces at once.
	 */
	let { file, piece, label = '' }: { file: MuseumFile; piece: Hung; label?: string } = $props();

	const uri = $derived(shownUri(file, piece));
	const post = $derived(uri ? posts.get(uri) : undefined);
	const artist = $derived(piece.a === undefined ? null : file.artists[piece.a]);
	const hidden = $derived(artist?.[1] === null || (post ? asksPrivacy(post.author) : false));
	const cover = $derived(post && !hidden && !warning(post) ? coverOf(post) : null);
	const words = $derived(post && !hidden ? (post.record.text ?? '').trim() : '');
	const by = $derived(
		hidden
			? 'Not shown here'
			: artist?.[1]?.startsWith('did:') && !post
				? 'An account that is gone'
				: artist
					? `@${post?.author.handle ?? artist[1]}`
					: piece.x
						? hostOf(piece.x)
						: 'From the thread'
	);
</script>

<a class="frame" href="?piece={piece.r}" data-sveltekit-preload-data="false">
	<span class="canvas">
		{#if cover}
			<img src={cover.src} alt={cover.alt} loading="lazy" decoding="async" />
		{:else if hidden}
			<span class="blank muted small">Its maker asks not to be shown to signed-out visitors</span>
		{:else if post === null}
			<span class="blank muted small">Gone from Bluesky</span>
		{:else if words}
			<span class="words">{words.slice(0, 160)}</span>
		{:else if piece.x}
			<span class="words mono">{hostOf(piece.x)}</span>
		{:else if piece.c}
			<span class="words">{piece.c.slice(0, 160)}</span>
		{:else}
			<span class="blank" aria-hidden="true"></span>
		{/if}
	</span>
	<span class="plaque">
		<span class="by">{by}</span>
		<span class="no mono">{label || `No. ${piece.no}`}</span>
	</span>
</a>

<style>
	.frame {
		display: grid;
		grid-template-rows: auto auto;
		min-width: 0;
		color: var(--text-primary);
		text-decoration: none;
	}

	.canvas {
		display: grid;
		place-items: center;
		aspect-ratio: 1;
		overflow: hidden;
		background: var(--bg-secondary);
		border: 6px solid var(--bg-elevated);
		outline: var(--edge) solid var(--border-medium);
		border-radius: 2px;
		transition: outline-color var(--motion-quick) var(--ease-soft);
	}

	.frame:hover .canvas,
	.frame:focus-visible .canvas {
		outline: 2px solid var(--room);
	}

	img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}

	.words {
		display: -webkit-box;
		padding: 12px;
		overflow: hidden;
		font-size: 0.84rem;
		line-height: 1.35;
		color: var(--text-secondary);
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 7;
		line-clamp: 7;
		overflow-wrap: anywhere;
	}

	.blank {
		padding: 12px;
		text-align: center;
	}

	.plaque {
		display: flex;
		gap: 8px;
		justify-content: space-between;
		padding: 6px 2px 0;
		font-size: 0.8rem;
		min-width: 0;
	}

	.by {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-weight: 600;
	}

	.no {
		flex: none;
		font-size: calc(0.78rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	@media (prefers-reduced-motion: reduce) {
		.canvas {
			transition: none;
		}
	}
</style>
