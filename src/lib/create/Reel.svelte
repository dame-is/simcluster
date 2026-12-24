<!--
  One reel of a tape deck in Create's Music: a wheel with three holes over
  the tape wound on it. The tape winds from one reel to the other as the
  loop goes by (--through, from 0 to 1, which ./Music.svelte writes above
  everything that shows one), so the `from` reel's disc shrinks while the
  `to` reel's grows. While `turning` the wheel goes round, once every four
  beats (--turn, set by whatever draws the deck).

  For someone who asks for less motion the wheel stands still: the counter,
  the lit step and the line across a cassette say where the tape is.

  ./Deck.svelte has two over the board, and ./Gallery.svelte two on the
  deck at the head of the shelf.
-->
<script lang="ts">
	let { side, turning = false }: { side: 'from' | 'to'; turning?: boolean } = $props();
</script>

<span class="cr-reel" data-side={side} data-turning={turning || undefined} aria-hidden="true">
	<i class="wound"></i>
	<svg viewBox="0 0 40 40">
		<circle class="rim" cx="20" cy="20" r="17" />
		<circle class="hole" cx="20" cy="9" r="3.4" />
		<circle class="hole" cx="29.5" cy="25.5" r="3.4" />
		<circle class="hole" cx="10.5" cy="25.5" r="3.4" />
		<circle class="hub" cx="20" cy="20" r="3" />
	</svg>
</span>

<style>
	.cr-reel {
		position: relative;
		display: grid;
		flex: none;
		place-items: center;
		width: var(--reel, 64px);
		height: var(--reel, 64px);
	}

	/* The tape wound on a reel: a disc that shrinks on one side and grows on the other as the loop goes by. */
	.wound {
		position: absolute;
		inset: 0;
		background: color-mix(in srgb, var(--ink) 38%, var(--well));
		border-radius: 50%;
		scale: calc(0.74 + (1 - var(--through, 0)) * 0.26);
	}

	.cr-reel[data-side='to'] .wound {
		scale: calc(0.74 + var(--through, 0) * 0.26);
	}

	svg {
		position: relative;
		width: 62%;
		height: 62%;
	}

	.rim {
		fill: var(--cap);
		stroke: var(--cap-edge);
		stroke-width: 1.5;
	}

	.hole {
		fill: var(--well);
		stroke: var(--cap-edge);
		stroke-width: 1;
	}

	.hub {
		fill: var(--ink);
	}

	.cr-reel[data-turning] svg {
		animation: turn var(--turn, 2.5s) linear infinite;
	}

	@keyframes turn {
		to {
			rotate: 360deg;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.cr-reel[data-turning] svg {
			animation: none;
		}
	}
</style>
