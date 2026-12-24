<script lang="ts">
	import { FLOOR } from '#lib/rooms.ts';
	import { AWAY_TILES, type RoomPart } from './away.ts';

	/**
	 * Home's floor the size of a stamp, for the card that offers the summary
	 * (./AwayNote.svelte): the rooms where something was added in their ink,
	 * deeper the busier, coming in one after another; the others in outline.
	 * It says at a glance where things happened, and the card says it in
	 * words, so it is hidden from a screen reader.
	 */
	let { parts }: { parts: readonly RoomPart[] } = $props();

	const top = $derived(Math.max(1, ...parts.map((p) => p.count)));
	const lit = $derived(
		new Map(parts.filter((p) => p.count > 0).map((p, i) => [p.room, { n: p.count, i }]))
	);
</script>

<svg class="mini" viewBox="0.5 0.5 35 21" aria-hidden="true" focusable="false">
	{#each AWAY_TILES as room (room.id)}
		{const on = $derived(lit.get(room.id))}
		{const box = $derived(room.cells)}
		<rect
			x={box.x + 0.15}
			y={box.y + 0.15}
			width={box.w - 0.3}
			height={box.h - 0.3}
			rx="0.5"
			class={on ? 'lit' : room.keeps ? 'quiet' : 'elsewhere'}
			style:--room={room.color}
			style:--heat={on ? 0.45 + 0.55 * (on.n / top) : 0}
			style:--i={on?.i ?? 0}
		/>
	{/each}
	<rect
		class="centre"
		x={FLOOR.centre.x + 0.6}
		y={FLOOR.centre.y + 0.6}
		width={FLOOR.centre.w - 1.2}
		height={FLOOR.centre.h - 1.2}
		rx="0.5"
	/>
</svg>

<style>
	.mini {
		display: block;
		width: 100%;
		height: auto;
	}

	rect {
		stroke-width: 0.3;
		vector-effect: non-scaling-stroke;
	}

	.lit {
		fill: color-mix(in srgb, var(--room) calc(var(--heat) * 100%), var(--bg-elevated));
		stroke: var(--room);
		stroke-width: 1px;
		animation: light var(--motion-panel) var(--ease-soft) both;
		animation-delay: calc(240ms + var(--i) * 90ms);
	}

	.quiet {
		fill: var(--bg-elevated);
		stroke: color-mix(in srgb, var(--room) 45%, var(--border-medium));
		stroke-width: 1px;
		stroke-dasharray: 2 2;
	}

	.elsewhere {
		fill: color-mix(in srgb, var(--room) 8%, var(--bg-primary));
		stroke: color-mix(in srgb, var(--room) 20%, var(--border-subtle));
		stroke-width: 1px;
	}

	.centre {
		fill: var(--bg-elevated);
		stroke: var(--text-primary);
		stroke-width: 1px;
	}

	@keyframes light {
		from {
			fill: var(--bg-elevated);
			stroke: color-mix(in srgb, var(--room) 30%, var(--border-medium));
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.lit {
			animation: none;
		}
	}
</style>
