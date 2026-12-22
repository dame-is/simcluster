<!--
  A line under a room's name while the room is open and what some members
  added to it is still on its way: their servers are slow to answer, or it is
  not known yet whether a block hides them (src/lib/atproto/opening.svelte.ts).
  Without it, a room missing people looks like one they have not written in.

  It holds back for a moment, so that it does not come and go when they are
  nearly here, and the site's mark waits for as long as it shows. A screen
  reader hears once that more is coming, and not each time the count drops.
-->
<script lang="ts">
	import { busy } from './busy.svelte.ts';
	import Logo from './Logo.svelte';
	import { fold } from './motion.ts';

	/** How long it holds back before it shows. */
	const UNSEEN = 800;

	let {
		of
	}: {
		/** How many members' things are still to come. */
		of: number;
	} = $props();

	const waiting = $derived(of > 0);
	/** The last count there was, so the line does not say none on its way out. */
	let last = 1;
	const n = $derived(waiting ? (last = of) : last);
	let shown = $state(false);

	$effect(() => {
		if (!waiting) return;
		const timer = setTimeout(() => (shown = true), UNSEEN);
		return () => {
			clearTimeout(timer);
			shown = false;
		};
	});

	$effect(() => {
		if (shown) return busy.hold();
	});
</script>

{#if shown}
	<p class="still" aria-hidden="true" in:fold out:fold>
		<Logo loader />
		<span>Still loading what {n === 1 ? 'one member' : `${n} members`} added…</span>
	</p>
{/if}
<p class="sr-only" role="status">{shown ? 'Still loading what some members added.' : ''}</p>

<style>
	.still {
		--logo-size: 22px;

		display: flex;
		align-items: center;
		gap: 10px;
		margin-top: calc(var(--cell) / 2);
		padding: 8px 12px;
		font-size: 0.9rem;
		color: var(--text-secondary);
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-medium);
		border-radius: var(--radius-control);
	}
</style>
