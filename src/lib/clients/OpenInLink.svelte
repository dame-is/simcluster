<script lang="ts">
	import { client } from './client.svelte.ts';

	/**
	 * OpenIn as a line of text, for a row of links (the Map's panel): "Open
	 * in Deer", and beside it a small arrow that opens the list of apps. The
	 * list is a ClientChooser with the id `chooser`, which the page puts
	 * outside the row, so that the row's own styles stay out of it.
	 */
	let { did, chooser }: { did: string; chooser: string } = $props();
</script>

<span class="open-link">
	<a href={client.profile(did)} rel="noopener noreferrer">Open in {client.current.name}</a>
	<button
		class="pick"
		type="button"
		popovertarget={chooser}
		aria-label="Choose the app Bluesky links open in"
		title="Choose the app Bluesky links open in"
	>
		<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
			<path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" />
		</svg>
	</button>
</span>

<style>
	.open-link {
		display: inline-flex;
		align-items: center;
		gap: 2px;
	}

	/* A small square to press, quieter than the link beside it. */
	.pick {
		display: inline-grid;
		place-items: center;
		width: 22px;
		height: 22px;
		padding: 0;
		color: var(--text-secondary);
		text-decoration: none;
		background: none;
		border: 1px solid transparent;
		border-radius: var(--radius-control);
		cursor: pointer;
	}

	@media (hover: hover) {
		.pick:hover {
			color: var(--text-primary);
			background: var(--bg-secondary);
			border-color: var(--border-subtle);
		}
	}

	@media (max-width: 760px) {
		.pick {
			width: 40px;
			height: 40px;
		}
	}
</style>
