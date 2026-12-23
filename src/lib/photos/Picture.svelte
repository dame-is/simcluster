<script lang="ts">
	import { untrack } from 'svelte';
	import type { Picture, PictureSource } from '#lib/atproto/pictures.svelte.ts';
	import type { SpacePicture } from '#lib/atproto/pictures.ts';

	/**
	 * One picture from one of the group's spaces: a photo in the pool, or a
	 * picture with a line of chat. It is fetched from its author's server only
	 * once it comes near the screen (`lazy`), and kept while this is on screen
	 * (src/lib/atproto/pictures.svelte.ts). Until then, or if it can't be
	 * fetched, the box keeps the picture's shape and says so.
	 */
	let {
		space,
		photo,
		fit = 'cover',
		lazy = true
	}: {
		/** Where it is kept: the Photos room's pool, or the rooms. */
		space: PictureSource;
		photo: SpacePicture;
		/** `cover` fills the box (a cover, a grid); `contain` shows all of it (the viewer). */
		fit?: 'cover' | 'contain';
		lazy?: boolean;
	} = $props();

	let seen = $state(false);
	const near = $derived(!lazy || seen);
	let picture = $state.raw<Picture | null>(null);

	/** Notice once the box comes within a screen or so of being seen, and fetch it then. */
	function watch(box: HTMLElement) {
		if (!lazy) return;
		const watcher = new IntersectionObserver(
			(entries) => {
				if (entries.some((entry) => entry.isIntersecting)) {
					seen = true;
					watcher.disconnect();
				}
			},
			{ rootMargin: '50% 0px' }
		);
		watcher.observe(box);
		return () => watcher.disconnect();
	}

	// The albums are put together again whenever the pool changes, so this goes by what the photo is, not by the object.
	const repo = $derived(photo.repo);
	const blob = $derived(photo.blob);
	const mime = $derived(photo.mime);

	// Hold it while it's here; let it go when it goes, or when the photo changes.
	$effect(() => {
		if (!near) return;
		// Kept as they are now: by the time this is let go, the props may name another photo.
		const [from, held, cid] = [space, repo, blob];
		// Untracked, or a picture that fails would run this again, and be fetched again at once.
		picture = untrack(() => from.hold(held, cid, mime));
		return () => {
			from.release(held, cid);
			picture = null;
		};
	});
</script>

<span class="picture" data-fit={fit} style:--ratio="{photo.width} / {photo.height}" {@attach watch}>
	{#if picture?.url}
		<img src={picture.url} alt={photo.alt} width={photo.width} height={photo.height} />
	{:else if picture?.failed}
		<span class="small muted say">This picture couldn’t be fetched.</span>
	{:else}
		<!-- Still until it is near enough to be fetched (src/app.css, .bone[data-still]). -->
		<span class="bone" data-shape="block" data-still={!near || undefined} aria-hidden="true"></span>
	{/if}
</span>

<style>
	.picture {
		position: relative;
		display: block;
		overflow: hidden;
		background: var(--bg-secondary);
	}

	.picture[data-fit='contain'] {
		aspect-ratio: var(--ratio);
		max-width: 100%;
		max-height: 100%;
		background: transparent;
	}

	img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
		animation: arrive var(--motion-quick) var(--ease-soft);
	}

	[data-fit='contain'] img {
		object-fit: contain;
	}

	.bone {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		border-radius: 0;
	}

	.say {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		padding: 8px;
		text-align: center;
	}

	@keyframes arrive {
		from {
			opacity: 0;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		img {
			animation: none;
		}
	}
</style>
