<script module lang="ts">
	/**
	 * A house: Home, wherever it is named (the way-finding, the list of
	 * places, the overview, the middle of the minimap). Drawn in a 16 by 16
	 * box, as a line, for drawings that place it themselves.
	 */
	export const HOME_PATH = 'M2.25 7.5 8 2.5l5.75 5M3.75 6.25v7h8.5v-7M6.75 13.25v-3.5h2.5v3.5';
</script>

<script lang="ts">
	let { size = 16 }: { size?: number } = $props();
</script>

<svg viewBox="0 0 16 16" width={size} height={size} aria-hidden="true" class="home">
	<path
		d={HOME_PATH}
		fill="none"
		stroke="currentColor"
		stroke-width="1.5"
		stroke-linecap="round"
		stroke-linejoin="round"
	/>
</svg>

<style>
	.home {
		flex: none;
	}
</style>
