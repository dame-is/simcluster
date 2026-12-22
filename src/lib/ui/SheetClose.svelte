<script lang="ts">
	/**
	 * The way to put a sheet away, in its top right corner, on a phone, where a
	 * sheet can cover the button that opened it and leave little room to press
	 * outside it. In a wide window it is not drawn. It shuts the popover named
	 * by `target` by the browser's popover attributes.
	 *
	 * Its cross ends where what is written in the sheet ends. The button is
	 * wider than the cross, to be easy to press, and reaches 8px past that
	 * edge, so the cross stands at the button's far end and not in its middle.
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
		/*
		 * The cross is the middle 8px of a drawing 16px wide, so 4px of padding
		 * past the drawing puts the cross 8px in from the button's end: on the
		 * edge the button's margin carries it past.
		 */
		.shut {
			display: inline-flex;
			flex: none;
			justify-content: flex-end;
			width: 44px;
			min-height: 40px;
			margin: -6px -8px -6px 0;
			padding: 0 4px 0 0;
			color: var(--text-tertiary);
		}
	}
</style>
