<script lang="ts">
	/** A cell with half of it inked in, for what is still being made. */
	let { size = 14 }: { size?: number } = $props();
</script>

<svg viewBox="0 0 16 16" width={size} height={size} aria-hidden="true" class="wip">
	<rect
		x="3"
		y="3"
		width="10"
		height="10"
		rx="1"
		fill="none"
		stroke="currentColor"
		stroke-width="1.6"
	/>
	<path d="M3 3h5v10H3z" fill="currentColor" />
</svg>

<style>
	.wip {
		flex: none;
	}
</style>
