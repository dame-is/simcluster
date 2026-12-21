<!--
  Over a room's bones, once they have been showing for a while: the mark
  waiting, what is being waited for, and how far it has got. Most rooms open
  sooner than that, and it is never seen; a member's first visit on a
  device, when every other member's records are read whole, takes longer
  (src/lib/atproto/copy.ts).

  It stands at the head of the room and stays in view as the bones scroll.
  The bones it stands on are hidden from screen readers, and so is this:
  src/lib/ui/Skeleton.svelte says once, in words, what is being waited for,
  where this would be read out again at every step.
-->
<script lang="ts">
	import Logo from './Logo.svelte';

	let {
		label,
		progress = null
	}: {
		/** What is being waited for: "Opening the rooms…". */
		label: string;
		/** How many members' records have been read, and of how many. */
		progress?: { done: number; of: number } | null;
	} = $props();

	const far = $derived(progress && progress.of > 1 ? progress : null);
</script>

<div class="underway">
	<div class="note">
		<Logo loader />
		<p>
			<span>{label}</span>
			{#if far}
				<span class="far mono">{far.done} of {far.of}</span>
				<span class="small muted first">The first time takes longest.</span>
			{/if}
		</p>
		{#if far}
			<i class="track"><i style:scale="{far.done / far.of} 1"></i></i>
		{/if}
	</div>
</div>

<style>
	/* It takes no room of its own, so the bones stand where the room will. */
	.underway {
		position: sticky;
		top: calc(var(--room-top) + var(--cell));
		z-index: 5;
		display: grid;
		justify-items: center;
		height: 0;
		animation: appear var(--motion-panel) 2s both var(--ease-soft);
	}

	/* The bones are on their way out: if it had not come up by now, it does not. */
	:global([inert]) .underway {
		animation-play-state: paused;
	}

	.note {
		--logo-size: 40px;

		position: relative;
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		align-items: center;
		gap: 14px;
		width: max-content;
		max-width: 100%;
		height: max-content;
		margin-top: 16px;
		padding: 14px 20px 14px 16px;
		overflow: hidden;
		color: var(--text-primary);
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-medium);
		border-radius: var(--radius-card);
		box-shadow: var(--shadow-pop);
	}

	p {
		display: grid;
		grid-template-columns: minmax(0, auto) auto;
		align-items: baseline;
		gap: 0 12px;
		margin: 0;
		font-weight: 600;
	}

	/* The figures keep their width as they go up, so nothing beside them moves. */
	.far {
		font-size: calc(0.9rem * var(--mono-scale));
		font-variant-numeric: tabular-nums;
		color: var(--text-secondary);
	}

	.first {
		grid-column: 1 / -1;
		font-weight: 400;
	}

	.track {
		position: absolute;
		inset: auto 0 0;
		height: 3px;
		background: color-mix(in srgb, var(--room) 18%, transparent);
	}

	.track i {
		display: block;
		height: 100%;
		background: var(--room);
		transform-origin: 0 50%;
		transition: scale var(--motion-panel) var(--ease-soft);
	}

	@keyframes appear {
		from {
			opacity: 0;
		}
	}

	/* Clear of the strip of channels at the head of the Chat room. */
	@media (max-width: 760px) {
		.note {
			margin-top: 56px;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.track i {
			transition: none;
		}
	}
</style>
