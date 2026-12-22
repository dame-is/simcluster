<script lang="ts">
	import { fades } from '#lib/ui/fades.ts';
	import { kept } from '#lib/ui/kept.svelte.ts';
	import type { Album } from './album.ts';
	import Picture from './Picture.svelte';
	import type { PhotoSpace } from './space.svelte.ts';

	/**
	 * An album's photos at full size, one at a time, with each one's
	 * description and what the camera said of it. A modal dialog, as the
	 * Feed's pictures are (src/lib/feed/Overlays.svelte): Escape or a press
	 * on the dark puts it away, and the arrow keys go through the album.
	 */
	let {
		space,
		album,
		index = $bindable(),
		oncomment
	}: {
		space: PhotoSpace;
		album: Album;
		/** The photo looked at, or null when the viewer is put away. */
		index: number | null;
		/** Comment on the photo looked at. */
		oncomment?: (photo: string) => void;
	} = $props();

	let dialog = $state<HTMLDialogElement>();
	/** Which photo, kept while the viewer fades away, so it doesn't empty as it goes. */
	const at = kept(() => index);
	const many = $derived(album.photos.length > 1);
	const photo = $derived(at.current === null ? null : (album.photos[at.current] ?? null));
	const taken = $derived(
		photo?.exif?.taken
			? new Date(photo.exif.taken).toLocaleDateString(undefined, {
					day: 'numeric',
					month: 'long',
					year: 'numeric'
				})
			: null
	);
	const camera = $derived(
		photo?.exif
			? [photo.exif.camera, photo.exif.lens, photo.exif.settings.join(' · ')].filter(Boolean)
			: []
	);

	$effect(() => {
		if (!dialog) return;
		const showing = index !== null && !!album.photos[index];
		if (showing && !dialog.open) dialog.showModal();
		if (!showing && dialog.open) dialog.close();
	});

	function step(by: number) {
		if (index === null) return;
		const n = album.photos.length;
		index = (index + by + n) % n;
	}

	function keys(event: KeyboardEvent) {
		if (!many) return;
		if (event.key === 'ArrowRight') step(1);
		if (event.key === 'ArrowLeft') step(-1);
	}
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog
	class="viewer drop"
	aria-label="Photo"
	bind:this={dialog}
	onclose={() => (index = null)}
	onkeydown={keys}
	onclick={(event) => {
		if (event.target === event.currentTarget || (event.target as HTMLElement).matches('figure'))
			dialog?.close();
	}}
>
	{#if photo}
		<figure>
			<div class="frame" style:--r={photo.width / photo.height}>
				{#key photo.uri}
					<Picture {space} {photo} fit="contain" lazy={false} />
				{/key}
			</div>
			<figcaption {@attach fades}>
				{#if many}
					<span class="mono n">{(at.current ?? 0) + 1} of {album.photos.length}</span>
				{/if}
				{#if photo.alt}<span class="alt">{photo.alt}</span>{/if}
				{#if camera.length || taken}
					<span class="exif small">
						{#if taken}<span>{taken}</span>{/if}
						{#each camera as line, i (i)}<span>{line}</span>{/each}
					</span>
				{/if}
			</figcaption>
		</figure>
		<div class="bar">
			{#if many}
				<button class="btn" data-size="small" type="button" onclick={() => step(-1)}>
					<span aria-hidden="true">←</span> Previous
				</button>
				<button class="btn" data-size="small" type="button" onclick={() => step(1)}>
					Next <span aria-hidden="true">→</span>
				</button>
			{/if}
			{#if oncomment}
				<button
					class="btn"
					data-size="small"
					type="button"
					onclick={() => {
						const uri = photo.uri;
						dialog?.close();
						oncomment(uri);
					}}
				>
					Comment on this one
				</button>
			{/if}
			<button class="btn" data-size="small" type="button" onclick={() => dialog?.close()}>
				Close
			</button>
		</div>
	{/if}
</dialog>

<style>
	dialog {
		color: var(--text-primary);
	}

	.viewer {
		width: 100vw;
		max-width: none;
		height: var(--window-h);
		max-height: none;
		margin: 0;
		padding: 0;
		background: transparent;
		border: 0;
	}

	.viewer[open] {
		display: grid;
		grid-template-rows: minmax(0, 1fr) auto;
	}

	.viewer::backdrop {
		background: rgb(0 0 0 / 0.86);
	}

	/* The photos do not drop in: they come up out of the dark where they are, and grow a little as they come. */
	.viewer,
	.viewer[open] {
		translate: none;
	}

	figure {
		display: grid;
		grid-template-rows: minmax(0, 1fr) auto;
		gap: 10px;
		place-items: center;
		min-height: 0;
		margin: 0;
		padding: max(16px, var(--inset-top)) 16px 0;
	}

	/*
	 * The room the photo has. The photo is as big as fits in it at its own
	 * shape, so its rounded corners are the photo's, as the Feed's are.
	 */
	.frame {
		display: grid;
		place-items: center;
		width: 100%;
		height: 100%;
		min-height: 0;
		container-type: size;
	}

	.frame > :global(.picture) {
		width: min(100cqw, 100cqh * var(--r));
		border-radius: var(--radius-card);
		scale: 0.97;
		transition: scale var(--motion-quick) var(--ease-exit);
	}

	.viewer[open] .frame > :global(.picture) {
		scale: 1;
		transition: scale var(--motion-panel) var(--ease-soft);
	}

	@starting-style {
		.viewer[open] .frame > :global(.picture) {
			scale: 0.94;
		}
	}

	figcaption {
		display: grid;
		gap: 4px;
		max-width: 70ch;
		max-height: 30vh;
		overflow-y: auto;
		font-size: 0.92rem;
		color: rgb(255 255 255 / 0.88);
		text-align: center;
	}

	.n {
		font-size: calc(0.8rem * var(--mono-scale));
		color: rgb(255 255 255 / 0.6);
	}

	.exif {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: 2px 14px;
		color: rgb(255 255 255 / 0.66);
	}

	.bar {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		justify-content: center;
		padding: 12px 16px calc(16px + env(safe-area-inset-bottom));
	}
</style>
