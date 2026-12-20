<!--
  The mark, waiting: for a wait that has the page, or a part of it, to itself.
  The Map shows it while its graph is read, and the page a sign-in comes back
  to shows it while that is finished. Where there is a layout to stand in for,
  bones do that instead (src/lib/ui/Skeleton.svelte).

  `label` says what is being waited for, and is read out. It shows under the
  mark unless `quiet` is set. Like bones, a loader holds back for a moment
  before it shows, so a wait that is over at once shows nothing.

  `cover` makes it a splash: the mark in the middle of the screen, over
  everything, the bar included. The splash in src/app.html is the same thing
  drawn without the site's code, for the moment before that has arrived.
-->
<script lang="ts">
	import { busy } from './busy.svelte.ts';
	import Logo from './Logo.svelte';

	let {
		label,
		size = 72,
		quiet = false,
		cover = false
	}: {
		/** What is being waited for: "Reading the map…". */
		label: string;
		/** How big the mark is, in pixels. */
		size?: number;
		/** Say the label to screen readers only. */
		quiet?: boolean;
		/** Stand over the whole screen, as a splash. */
		cover?: boolean;
	} = $props();

	// The bar's mark waits along with this one.
	$effect(() => busy.hold());
</script>

<div class={['loader', { cover }]} role="status" style:--logo-size="{size}px">
	<Logo loader />
	<p class={quiet ? 'sr-only' : 'mono'}>{label}</p>
</div>

<style>
	.loader {
		display: grid;
		justify-items: center;
		/* The community stepping out goes a little past the mark's own box. */
		gap: calc(8px + var(--logo-size) * 0.14);
		color: var(--text-primary);
		animation: appear var(--motion-panel) 160ms both var(--ease-soft);
	}

	.cover {
		position: fixed;
		inset: 0;
		z-index: 2000;
		place-content: center;
		background: var(--bg-primary);
	}

	p {
		font-size: calc(0.86rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	@keyframes appear {
		from {
			opacity: 0;
		}
	}
</style>
