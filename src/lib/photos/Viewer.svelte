<script lang="ts" module>
	import type { SpacePicture } from '#lib/atproto/pictures.ts';
	import type { Exif } from './album.ts';

	/**
	 * A picture as the viewer shows it: a photo in an album, with its address
	 * and what its camera said of it, or a picture that went with a line of chat.
	 */
	export type Shown = SpacePicture & { uri?: string; exif?: Exif | null };

	/**
	 * Where a picture stands on the page under the viewer: the box it is shown
	 * in there, and whether what the box shows is that picture. A pile's top
	 * print stands for every picture in the pile, and shows only the first.
	 */
	export type Standing = { box: HTMLElement; same: boolean };
</script>

<script lang="ts">
	import { untrack } from 'svelte';
	import type { PictureSource } from '#lib/atproto/pictures.svelte.ts';
	import { fades } from '#lib/ui/fades.ts';
	import { kept } from '#lib/ui/kept.svelte.ts';
	import { EASE, PANEL, QUICK, still, TRAVEL } from '#lib/ui/motion.ts';
	import { fitIn, flightFrom, type Box } from './flight.ts';
	import Picture from './Picture.svelte';

	/**
	 * Pictures at full size, one at a time, each with its description: an
	 * album's photos, with what the camera said of each, or the pictures that
	 * went with a line of chat (src/lib/talk/Channel.svelte). A modal dialog,
	 * as the Feed's pictures are (src/lib/feed/Overlays.svelte): Escape or a
	 * press on the dark puts it away, and the arrow keys go through them.
	 *
	 * Told where a picture stands on the page (`from`), the viewer opens out of
	 * that place and goes back into it: the picture grows from its print to
	 * full size while the dark comes up behind it, and shrinks back onto the
	 * print as the dark goes (./flight.ts). The print is empty for as long as
	 * its picture is out of it. Where there is no such place, or less motion
	 * is asked for, the viewer fades as any dialog does (`dialog.drop` in
	 * src/motion.css).
	 */
	let {
		space,
		photos,
		index = $bindable(),
		oncomment,
		label = 'Photo',
		from
	}: {
		/** Where the pictures are kept: the Photos room's pool, or the rooms. */
		space: PictureSource;
		photos: readonly Shown[];
		/** The picture looked at, or null when the viewer is put away. */
		index: number | null;
		/** Comment on the photo looked at, by its address. */
		oncomment?: (photo: string) => void;
		/** What the viewer is called, for someone who can't see it. */
		label?: string;
		/** Where the picture at `index` stands on the page just now, if it does. */
		from?: (index: number) => Standing | null;
	} = $props();

	let dialog = $state<HTMLDialogElement>();
	/** Which picture, kept while the viewer fades away, so it doesn't empty as it goes. */
	const at = kept(() => index);
	const many = $derived(photos.length > 1);
	const photo = $derived(at.current === null ? null : (photos[at.current] ?? null));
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
		const showing = index !== null && !!photos[index];
		if (showing && !dialog.open) untrack(() => open(index!));
		if (!showing && dialog.open) dialog.close();
	});

	function step(by: number) {
		if (index === null || leaving) return;
		const n = photos.length;
		index = (index + by + n) % n;
	}

	function keys(event: KeyboardEvent) {
		if (!many) return;
		if (event.key === 'ArrowRight') step(1);
		if (event.key === 'ArrowLeft') step(-1);
	}

	/* ── Out of its place on the page, and back into it ── */

	/** The box on the page left empty while its picture is out of it. */
	let lifted: HTMLElement | null = null;
	/** The moves under way: the picture's first, then the words' and the buttons'. */
	let flights: Animation[] = [];
	/** Whether the picture is on its way back, after which the viewer closes. */
	let leaving = false;

	const pictureIn = () => dialog?.querySelector<HTMLElement>('.frame > .picture') ?? null;
	const wordsIn = () => [...(dialog?.querySelectorAll<HTMLElement>('figcaption, .bar') ?? [])];

	/** Where a box stands, by its middle and its size as laid out: a turned print's own box, not the larger one it fills. */
	function boxOf(node: HTMLElement): Box {
		const rect = node.getBoundingClientRect();
		const width = node.offsetWidth || rect.width;
		const height = node.offsetHeight || rect.height;
		return {
			left: rect.left + (rect.width - width) / 2,
			top: rect.top + (rect.height - height) / 2,
			width,
			height
		};
	}

	/** How far a box on the page is turned, in degrees, where it says (`--tilt`, as a print does). */
	const tiltOf = (node: HTMLElement) =>
		parseFloat(getComputedStyle(node).getPropertyValue('--tilt')) || 0;

	/** The move between the picture at full size and its place on the page, if it has one. */
	function wayFor(i: number) {
		const shown = photos[i];
		const picture = pictureIn();
		const standing = shown && picture && !still() ? (from?.(i) ?? null) : null;
		if (!standing || !picture) return null;
		const place = fitIn(boxOf(standing.box), shown.width / shown.height);
		const move = flightFrom(place, boxOf(picture), tiltOf(standing.box));
		return move ? { standing, picture, move } : null;
	}

	function putDown() {
		if (lifted) lifted.style.visibility = '';
		lifted = null;
	}

	function settle() {
		for (const flight of flights) flight.cancel();
		flights = [];
	}

	function open(i: number) {
		if (!dialog) return;
		settle();
		leaving = false;
		dialog.removeAttribute('data-leaving');
		// Said before it shows, so the dialog doesn't fade in whole: its picture is there from the first frame.
		dialog.toggleAttribute('data-flown', !still() && !!from?.(i));
		dialog.showModal();
		const way = dialog.hasAttribute('data-flown') ? wayFor(i) : null;
		if (!way) {
			dialog.removeAttribute('data-flown');
			return;
		}
		flights = [
			way.picture.animate([{ transform: way.move }, { transform: 'none' }], {
				duration: TRAVEL,
				easing: EASE.move
			}),
			...wordsIn().map((node) =>
				node.animate([{ opacity: 0 }, { opacity: 1 }], { duration: PANEL, easing: EASE.soft })
			)
		];
		if (way.standing.same) {
			lifted = way.standing.box;
			lifted.style.visibility = 'hidden';
		}
	}

	/**
	 * Send the picture back to its place on the page, and close once it is
	 * there. False when there is no such place, and the viewer is still open.
	 */
	function flyBack(): boolean {
		if (!dialog?.open || index === null) return false;
		if (leaving) return true;
		const picture = pictureIn();
		// Where it has got to, if it was still on its way out.
		const now = picture ? getComputedStyle(picture).transform : 'none';
		settle();
		const way = wayFor(index);
		if (!way) {
			dialog.removeAttribute('data-flown');
			putDown();
			return false;
		}
		leaving = true;
		dialog.setAttribute('data-flown', '');
		dialog.setAttribute('data-leaving', '');
		// A pile's top print shows its first picture. Any other goes back onto the pile, and fades into it.
		const same = way.standing.same;
		if (!same) putDown();
		const back = way.picture.animate(
			[
				{ transform: now, opacity: 1 },
				{ opacity: 1, offset: 0.5 },
				{ transform: way.move, opacity: same ? 1 : 0 }
			],
			{ duration: PANEL, easing: EASE.move, fill: 'forwards' }
		);
		flights = [
			back,
			...wordsIn().map((node) =>
				node.animate([{ opacity: 1 }, { opacity: 0 }], {
					duration: QUICK,
					easing: EASE.exit,
					fill: 'forwards'
				})
			)
		];
		back.finished.then(
			() => {
				if (flights[0] !== back) return;
				// The print has its picture again in the same frame the viewer goes.
				putDown();
				dialog?.close();
			},
			() => {}
		);
		return true;
	}

	function leave() {
		if (!flyBack()) dialog?.close();
	}

	function closed() {
		settle();
		leaving = false;
		putDown();
		dialog?.removeAttribute('data-leaving');
		index = null;
	}

	$effect(() => () => {
		settle();
		putDown();
	});
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog
	class="viewer drop"
	aria-label={label}
	bind:this={dialog}
	onclose={closed}
	oncancel={(event) => {
		// Escape: the picture goes back to its place first, where it has one.
		if (flyBack()) event.preventDefault();
	}}
	onkeydown={keys}
	onclick={(event) => {
		if (
			event.target === event.currentTarget ||
			(event.target as HTMLElement).matches('figure, .frame')
		)
			leave();
	}}
>
	{#if photo}
		<figure>
			<div class="frame" style:--r={photo.width / photo.height}>
				{#key `${photo.repo} ${photo.blob}`}
					<Picture {space} {photo} fit="contain" lazy={false} />
				{/key}
			</div>
			<figcaption {@attach fades}>
				{#if many}
					<span class="mono n">{(at.current ?? 0) + 1} of {photos.length}</span>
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
			{#if oncomment && photo.uri}
				<button
					class="btn"
					data-size="small"
					type="button"
					onclick={() => {
						const uri = photo.uri;
						dialog?.close();
						if (uri) oncomment(uri);
					}}
				>
					Comment on this one
				</button>
			{/if}
			<button class="btn" data-size="small" type="button" onclick={leave}>Close</button>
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

	/*
	 * Opened out of a picture's place on the page (`from`, above): the dialog
	 * is whole from the first frame, since its picture is the one that was on
	 * the page, and the script moves that. Only the dark fades, and it goes
	 * again while the picture is on its way back. The script sets both
	 * attributes itself, before the dialog shows, so they are named as global.
	 */
	.viewer:global([data-flown]),
	.viewer:global([data-flown][open]) {
		opacity: 1;
		transition: none;
	}

	.viewer:global([data-flown]) .frame > :global(.picture) {
		scale: 1;
		transition: none;
	}

	.viewer:global([data-flown]) .frame :global(img) {
		animation: none;
	}

	.viewer:global([data-leaving])::backdrop {
		opacity: 0;
		transition: opacity var(--motion-panel) var(--ease-exit);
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
