<script lang="ts">
	/**
	 * The way to put a sheet away, in its top right corner, on a phone. There
	 * a sheet can cover the button that opened it, and a press outside it has
	 * little room left to land, so each sheet has this, as the overview has
	 * its own. In a wide window the sheets hang from their buttons, a press
	 * anywhere else or Escape puts them away, and this is not drawn.
	 *
	 * It shuts the popover named by `target`, its own sheet, by the browser's
	 * popover attributes: there is nothing to run.
	 */
	let { target }: { target: string } = $props();
</script>

<button
	class="btn shut"
	data-kind="quiet"
	data-size="small"
	type="button"
	popovertarget={target}
	popovertargetaction="hide"
>
	<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
		<path d="m4 4 8 8m0-8-8 8" fill="none" stroke="currentColor" stroke-width="1.6" />
	</svg>
	<span class="sr-only">Close</span>
</button>

<style>
	.shut {
		display: none;
	}

	@media (max-width: 760px) {
		.shut {
			display: inline-flex;
			flex: none;
			width: 44px;
			min-height: 40px;
			margin: -6px -8px -6px 0;
			padding: 0;
			color: var(--text-tertiary);
		}
	}
</style>
