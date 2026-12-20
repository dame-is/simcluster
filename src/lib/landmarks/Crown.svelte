<script lang="ts">
	/** A small crown, the Top Chicken mark. */
	let { size = 12 }: { size?: number } = $props();
</script>

<svg viewBox="0 0 16 12" width={size} height={(size * 12) / 16} aria-hidden="true">
	<path d="M1 3.5 4.5 7 8 1.5 11.5 7 15 3.5 13.5 11h-11Z" fill="currentColor" />
</svg>

<style>
	svg {
		flex: none;
		display: inline-block;
		vertical-align: -1px;
	}
</style>
