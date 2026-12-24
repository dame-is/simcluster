<script lang="ts">
	import type { Art } from './board.ts';

	/**
	 * A game's picture, in the ink of whatever it is set in (`currentColor`).
	 *
	 * With `draws`, its lines are drawn from start to end as it comes onto the
	 * page. A cabinet asks for that, and says with `--i` how long to wait its
	 * turn (Cabinet.svelte). Each line is a path that counts its own length as
	 * 1, a ring included, so one rule draws them all. Where less motion is
	 * asked for the picture is there from the start.
	 */
	let { art, draws = false }: { art: Art; draws?: boolean } = $props();

	/** A ring as a path, begun at its top and going round the way a clock does. */
	const ring = (cx: number, cy: number, r: number) =>
		`M${cx} ${cy - r}a${r} ${r} 0 1 1 0 ${2 * r}a${r} ${r} 0 1 1 0 ${-2 * r}`;
</script>

<svg
	viewBox="0 0 120 120"
	fill="none"
	stroke="currentColor"
	stroke-width="5"
	stroke-linecap="round"
	stroke-linejoin="round"
	aria-hidden="true"
	data-draws={draws || undefined}
>
	{#each art.rings ?? [] as [cx, cy, r], i (i)}
		<path d={ring(cx, cy, r)} pathLength="1" />
	{/each}
	{#each art.lines ?? [] as d, i (i)}
		<path {d} pathLength="1" />
	{/each}
	{#each art.dots ?? [] as [cx, cy, r], i (i)}
		<circle {cx} {cy} {r} fill="currentColor" stroke="none" />
	{/each}
</svg>

<style>
	/* The gap is longer than the line, so nothing of the next dash shows while this one is held back. */
	svg[data-draws] path {
		stroke-dasharray: 1 2;
		animation: draw calc(var(--motion-travel) * 2) var(--ease-soft) backwards;
		animation-delay: calc(var(--i, 0) * 60ms + var(--motion-press));
	}

	@keyframes draw {
		from {
			stroke-dashoffset: 1.02;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		svg[data-draws] path {
			animation: none;
		}
	}
</style>
