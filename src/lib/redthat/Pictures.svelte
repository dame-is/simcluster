<script lang="ts">
	import type { Picture } from './community.ts';
	import type { RedthatSpace } from './space.svelte.ts';

	/**
	 * The pictures in a post or comment. They are kept by whoever posted
	 * them, and only the group's members may see them, so each is fetched
	 * through the community (RedthatSpace.picture) rather than linked to. A
	 * picture keeps its shape while it loads, where the record gives it.
	 * Pressing one opens it full size in a new tab.
	 */
	let { space, pictures }: { space: RedthatSpace; pictures: readonly Picture[] } = $props();
</script>

<div class="pictures" data-count={Math.min(pictures.length, 4)}>
	{#each pictures as picture (picture.cid)}
		{const ratio = $derived(
			picture.aspect ? `${picture.aspect.width} / ${picture.aspect.height}` : '4 / 3'
		)}
		<figure style:aspect-ratio={pictures.length === 1 ? ratio : undefined}>
			{#await space.picture(picture.repo, picture.cid)}
				<span class="wait" aria-label="Loading a picture"></span>
			{:then url}
				{#if url}
					<a href={url} target="_blank" rel="noopener">
						<img src={url} alt={picture.alt} loading="lazy" decoding="async" />
					</a>
				{:else}
					<span class="gone small muted">
						This picture couldn’t be loaded.{#if picture.alt}
							It shows: {picture.alt}{/if}
					</span>
				{/if}
			{/await}
		</figure>
	{/each}
</div>

<style>
	.pictures {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 6px;
		max-width: 560px;
	}

	.pictures[data-count='1'] {
		grid-template-columns: minmax(0, 1fr);
	}

	figure {
		position: relative;
		max-height: 520px;
		margin: 0;
		overflow: hidden;
		aspect-ratio: 4 / 3;
		background: var(--bg-secondary);
		border-radius: var(--radius-control);
	}

	a,
	img {
		display: block;
		width: 100%;
		height: 100%;
	}

	img {
		object-fit: cover;
	}

	.pictures[data-count='1'] img {
		object-fit: contain;
	}

	.wait,
	.gone {
		display: grid;
		place-items: center;
		height: 100%;
		padding: 12px;
		text-align: center;
	}
</style>
