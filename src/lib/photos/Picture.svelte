<script lang="ts">
	import type { Photo } from './album.ts';
	import type { Picture, PhotoSpace } from './space.svelte.ts';

	/**
	 * One photo from the group's pool. The picture is fetched from its
	 * author's server only once it comes near the screen (`lazy`), and kept
	 * while this is on screen (./space.svelte.ts). Until then, or if it can't
	 * be fetched, the box keeps the photo's shape and says so.
	 */
	let {
		space,
		photo,
		fit = 'cover',
		lazy = true,
		blur = false
	}: {
		space: PhotoSpace;
		photo: Photo;
		/** `cover` fills the box (a cover, a grid); `contain` shows all of it (the viewer). */
		fit?: 'cover' | 'contain';
		lazy?: boolean;
		/** Blurred, behind a content warning. */
		blur?: boolean;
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
		picture = from.hold(held, cid, mime);
		return () => {
			from.release(held, cid);
			picture = null;
		};
	});
</script>

<span
	class="picture"
	data-fit={fit}
	data-blur={blur || undefined}
	style:--ratio="{photo.width} / {photo.height}"
	{@attach watch}
>
	{#if picture?.url}
		<img src={picture.url} alt={blur ? '' : photo.alt} width={photo.width} height={photo.height} />
	{:else if picture?.failed}
		<span class="small muted say">This picture couldn’t be fetched.</span>
	{:else}
		<span class="bone" aria-hidden="true"></span>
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

	[data-blur] img {
		filter: blur(28px) saturate(0.6);
		scale: 1.15;
	}

	.bone {
		position: absolute;
		inset: 0;
		background: var(--bg-secondary);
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
