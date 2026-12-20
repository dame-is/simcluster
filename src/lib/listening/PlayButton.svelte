<script lang="ts">
	import { player } from './player.svelte.ts';
	import type { PlyrTrack } from './plyr.ts';

	/**
	 * Play a plyr.fm track, laid over its cover. On the one that is playing
	 * it pauses, and shows that it is playing while the pointer is elsewhere.
	 */
	let { track, list }: { track: PlyrTrack; list: readonly PlyrTrack[] } = $props();

	const loaded = $derived(player.isLoaded(track));
	const playing = $derived(loaded && player.playing);
	const what = $derived(track.artist ? `${track.title} by ${track.artist}` : track.title);
</script>

<button
	class="play"
	type="button"
	data-loaded={loaded ? '' : undefined}
	data-playing={playing ? '' : undefined}
	aria-label={playing ? `Pause ${what}` : `Play ${what}`}
	onclick={() => player.play(track, list)}
>
	<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
		{#if playing}
			<path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor" />
		{:else}
			<path d="M8 5.5v13l11-6.5z" fill="currentColor" />
		{/if}
	</svg>
</button>

<style>
	.play {
		display: grid;
		place-items: center;
		padding: 0;
		color: var(--on-room);
		cursor: pointer;
		background: color-mix(in srgb, var(--room) 72%, transparent);
		border: 0;
		border-radius: min(4px, var(--radius-card));
		opacity: 0;
		transition: opacity var(--motion-quick) var(--ease-soft);
	}

	.play:hover,
	.play:focus-visible,
	.play[data-loaded] {
		opacity: 1;
	}

	/* On a touch screen there is no pointing first: the button is always there. */
	@media (hover: none) {
		.play {
			opacity: 0.92;
		}
	}
</style>
