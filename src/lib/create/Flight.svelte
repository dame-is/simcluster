<!--
  A tape on its way to the group's shelf, in Create's Music: the cassette
  that was on the save card (./SaveCard.svelte) lifts, tips and flies to the
  place it has on the shelf, where the shelf shows it land
  (./GroupShelf.svelte). When the shelf is out of sight, further down the
  page, it flies off the foot of the window towards it.

  It is there to make saving a tape feel like handing something over, and
  it changes nothing: the tape is written before the cassette moves
  (./group.svelte.ts). For someone who asks for less motion there is no
  flight, and the tape is simply on the shelf.

  The cassette is drawn in the browser's top layer, so it is over the card
  as that closes and is placed by the window whatever the page is doing.
-->
<script lang="ts">
	import { tick } from 'svelte';
	import { prefersReducedMotion } from 'svelte/motion';
	import Cassette from './Cassette.svelte';
	import { groupShelf } from './group.svelte.ts';

	const flight = $derived(groupShelf.flight);
	let node = $state<HTMLElement>();

	$effect(() => {
		const going = flight;
		const el = node;
		if (!going || !el) return;
		if (prefersReducedMotion.current) {
			groupShelf.land(going.id);
			return;
		}
		let over = false;
		let motion: Animation | undefined;
		el.showPopover();
		// The shelf has drawn the tape's place by the next turn.
		void tick().then(() => {
			if (over) return;
			const place = document
				.querySelector(`[data-shelf-tape="${CSS.escape(going.id)}"] .cassette`)
				?.getBoundingClientRect();
			const { x, y, w, h } = going.from;
			const seen = !!place && place.top < innerHeight - 24 && place.bottom > 24;
			/*
			 * Onto its place, drawn at the width it has there so that it arrives the size of
			 * the one that takes over from it; or, with the shelf out of sight, growing small
			 * past the foot of the window, towards where the shelf is.
			 */
			const end =
				seen && place
					? { translate: `${place.left}px ${place.top}px`, width: `${place.width}px`, scale: 1 }
					: {
							translate: `${(place ? place.left + place.width / 2 : innerWidth / 2) - w / 2}px ${innerHeight - h * 0.1}px`,
							width: `${w}px`,
							scale: 0.5
						};
			const tx = seen && place ? place.left : x;
			motion = el.animate(
				[
					{ translate: `${x}px ${y}px`, width: `${w}px`, scale: 1, rotate: '0deg' },
					{
						translate: `${x + (tx - x) * 0.2}px ${y - 40}px`,
						width: `${w}px`,
						scale: 1.07,
						rotate: '-8deg',
						offset: 0.3
					},
					{ ...end, rotate: seen ? '0deg' : '10deg' }
				],
				{ duration: seen ? 780 : 640, easing: 'cubic-bezier(0.45, 0, 0.3, 1)', fill: 'forwards' }
			);
			motion.finished.then(
				() => groupShelf.land(going.id),
				() => {}
			);
		});
		return () => {
			over = true;
			motion?.cancel();
			if (el.matches(':popover-open')) el.hidePopover();
		};
	});
</script>

{#if flight}
	<div
		class="cr-flight"
		popover="manual"
		aria-hidden="true"
		bind:this={node}
		style:width="{flight.from.w}px"
		style:translate="{flight.from.x}px {flight.from.y}px"
	>
		<Cassette tape={flight.tape} />
	</div>
{/if}

<style>
	.cr-flight {
		position: fixed;
		inset: 0 auto auto 0;
		padding: 0;
		margin: 0;
		overflow: visible;
		pointer-events: none;
		background: none;
		border: 0;
		filter: drop-shadow(0 10px 14px color-mix(in srgb, var(--text-primary) 22%, transparent));
	}
</style>
