<!--
  A tape on its way to the group's shelf, in Create's Music: the cassette
  that was on the save card (./SaveCard.svelte) lifts, tips and flies into
  the Shelf key on the board's bar (./Deck.svelte), growing small as it
  goes, and the key dips as it arrives. The shelf itself is Music's front
  page (./Gallery.svelte), which that key leads to. When the key is out of
  sight, up or down the page, the cassette flies off that edge of the
  window towards it.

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
		// The card has closed by the next turn, and the key is where it will be.
		void tick().then(() => {
			if (over) return;
			const door = document.querySelector('[data-shelf-door]')?.getBoundingClientRect();
			const { x, y, w, h } = going.from;
			const seen = !!door && door.top < innerHeight - 8 && door.bottom > 8;
			/*
			 * Into the key, growing small enough to go in; or, with the key out of sight,
			 * off the edge of the window it is past, towards it.
			 */
			const small = door ? Math.max(0.12, Math.min(0.4, door.width / w)) : 0.3;
			const to = door
				? { x: door.left + door.width / 2 - w / 2, y: door.top + door.height / 2 - h / 2 }
				: { x, y: innerHeight };
			if (!seen) to.y = door && door.bottom <= 8 ? -h : innerHeight;
			motion = el.animate(
				[
					{ translate: `${x}px ${y}px`, scale: 1, rotate: '0deg', opacity: 1 },
					{
						translate: `${x + (to.x - x) * 0.2}px ${y - 40}px`,
						scale: 1.07,
						rotate: '-8deg',
						opacity: 1,
						offset: 0.3
					},
					{
						translate: `${to.x}px ${to.y}px`,
						scale: seen ? small : 0.5,
						rotate: seen ? '0deg' : '10deg',
						opacity: seen ? 0.85 : 1
					}
				],
				{ duration: seen ? 720 : 640, easing: 'cubic-bezier(0.45, 0, 0.3, 1)', fill: 'forwards' }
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
