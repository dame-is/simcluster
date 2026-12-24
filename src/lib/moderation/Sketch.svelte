<script lang="ts">
	import { boundsOf, pathData } from '#lib/board/board.ts';

	/**
	 * A reported drawing from the whiteboard, small, for the back room
	 * (./QueueItem.svelte): its ink on its own, without the rest of the board
	 * round it. What the drawing rubs out isn't shown.
	 */
	let {
		strokes
	}: { strokes: readonly { tool: string; color?: string; width: number; points: number[] }[] } =
		$props();

	const INKS = ['data-1', 'data-2', 'data-3', 'data-4'];
	const ink = (color = '') => (INKS.includes(color) ? `var(--${color})` : 'var(--text-primary)');

	const lines = $derived(strokes.filter((s) => s.tool === 'marker' && s.points.length > 1));
	const box = $derived.by(() => {
		const all = lines.map((line) => boundsOf(line.points, line.width));
		const x = Math.min(...all.map((b) => b.x));
		const y = Math.min(...all.map((b) => b.y));
		return {
			x,
			y,
			w: Math.max(...all.map((b) => b.x + b.w)) - x,
			h: Math.max(...all.map((b) => b.y + b.h)) - y
		};
	});
</script>

{#if lines.length}
	<svg viewBox="{box.x} {box.y} {box.w} {box.h}" role="img" aria-label="The drawing">
		{#each lines as line, i (i)}
			<path
				d={line.points.length < 4
					? `M${line.points[0]} ${line.points[1]}h0`
					: pathData(line.points)}
				fill="none"
				stroke={ink(line.color)}
				stroke-width={line.width}
				stroke-linecap="round"
				stroke-linejoin="round"
			/>
		{/each}
	</svg>
{/if}

<style>
	svg {
		width: 100%;
		max-width: 320px;
		height: 180px;
		padding: 8px;
		background: var(--bg-primary);
		border: var(--edge) solid var(--border-subtle);
		border-radius: var(--radius-control);
	}
</style>
