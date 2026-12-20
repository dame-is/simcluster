<script lang="ts">
	import type { Art } from './board.ts';

	/** A game's picture, in the ink of whatever it is set in (`currentColor`). */
	let { art }: { art: Art } = $props();
</script>

<svg
	viewBox="0 0 120 120"
	fill="none"
	stroke="currentColor"
	stroke-width="5"
	stroke-linecap="round"
	stroke-linejoin="round"
	aria-hidden="true"
>
	{#each art.rings ?? [] as [cx, cy, r], i (i)}
		<circle {cx} {cy} {r} />
	{/each}
	{#each art.lines ?? [] as d, i (i)}
		<path {d} />
	{/each}
	{#each art.dots ?? [] as [cx, cy, r], i (i)}
		<circle {cx} {cy} {r} fill="currentColor" stroke="none" />
	{/each}
</svg>
