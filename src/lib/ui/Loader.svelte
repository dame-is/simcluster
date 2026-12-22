<!--
  The mark, waiting: for a wait that has the page, or a part of it, to itself.
  The Map shows it while its graph is read, and the page a sign-in comes back
  to shows it while that is finished. Where there is a layout to stand in for,
  bones do that instead (src/lib/ui/Skeleton.svelte).

  `label` says what is being waited for, under the mark. Like bones, a loader
  holds back for a moment before it shows, so a wait that is over at once
  shows nothing.

  The splash in src/app.html is the same drawing without the site's code, for
  the moment before that has arrived.
-->
<script lang="ts">
	import { busy } from './busy.svelte.ts';
	import Logo from './Logo.svelte';

	let {
		label,
		size = 72
	}: {
		/** What is being waited for: "Reading the map…". */
		label: string;
		/** How big the mark is, in pixels. */
		size?: number;
	} = $props();

	// The bar's mark waits along with this one.
	$effect(() => busy.hold());
</script>

<div class="loader" role="status" style:--logo-size="{size}px">
	<Logo loader />
	<p class="mono">{label}</p>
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
