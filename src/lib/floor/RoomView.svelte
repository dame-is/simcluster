<script lang="ts">
	import { loadGround } from '#lib/directory/ground.ts';
	import { communityColor, loadDirectory } from '#lib/directory/load.ts';
	import type { RoomId } from '#lib/rooms.ts';
	import { SKETCHES } from './views.ts';

	/**
	 * A glimpse of a room, in its tile on Home: a pane of the room's page
	 * under the tile's name, running on past the tile's foot, so the tile is
	 * a window onto the room rather than a label for it. The Map's pane is
	 * the map itself, the Map room's own outlines and places; the others are
	 * sketches (views.ts).
	 *
	 * What is in the pane sits a little behind the tile: as the floor is
	 * dragged, it moves a little less than the tile does, the way a view
	 * does through a window. It goes no further than the pane has drawn
	 * past its edges (DEPTH), and keeps still for anyone who has asked for
	 * less motion.
	 *
	 * A room someone may not go into has its pane frosted, so there is
	 * something in there to see but not what.
	 */
	let {
		id,
		centre,
		shut = false,
		pending = false
	}: {
		id: RoomId;
		/** The middle of the tile, on the floor, for how far it is from the middle of the window. */
		centre: { x: number; y: number };
		shut?: boolean;
		pending?: boolean;
	} = $props();

	/** How far past the pane's edges the view is drawn, for it to move into. */
	const DEPTH = 12;

	let w = $state(0);
	let h = $state(0);
	/** The box the view is drawn in: the pane, and DEPTH more on every side. */
	const size = $derived({ w: w + 2 * DEPTH, h: h + 2 * DEPTH });
	const sketch = $derived(SKETCHES[id]);
	const shapes = $derived(sketch && w > 0 && h > 0 ? sketch(size) : []);

	const map = $derived(id === 'map' ? Promise.all([loadGround(), loadDirectory()]) : null);
</script>

<span
	class="view"
	data-shut={shut || undefined}
	data-pending={pending || undefined}
	aria-hidden="true"
	bind:clientWidth={w}
	bind:clientHeight={h}
	style:--cx="{centre.x}px"
	style:--cy="{centre.y}px"
	style:--depth="{DEPTH}px"
>
	<span class="scene">
		<svg width={size.w} height={size.h} viewBox="0 0 {size.w} {size.h}">
			{#if map}
				{#await map then [ground, directory]}
					{#if ground && size.w > 0}
						{const s = $derived(Math.max(size.w / ground.width, size.h / ground.height) * 1.25)}
						<g
							transform="translate({(size.w - ground.width * s) / 2} {(size.h - ground.height * s) /
								2}) scale({s})"
						>
							{#each ground.broad as d, c (c)}
								<path
									class="land"
									{d}
									style:--c={communityColor(directory, directory.communities[c])}
									stroke-width={1.5 / s}
								/>
							{/each}
							{#each ground.x as x, i (i)}
								<circle
									cx={x}
									cy={ground.y[i]}
									r={2.6 / s}
									style:fill={communityColor(directory, directory.members[i]?.community ?? '')}
								/>
							{/each}
						</g>
					{/if}
				{/await}
			{:else}
				{#each shapes as shape, i (i)}
					{#if shape.kind === 'rect'}
						<rect
							class="f-{shape.fill ?? 'none'} s-{shape.stroke ?? 'none'}"
							x={shape.x}
							y={shape.y}
							width={shape.w}
							height={shape.h}
							rx={shape.r}
							stroke-width={shape.line}
						/>
					{:else if shape.kind === 'circle'}
						<circle
							class="f-{shape.fill ?? 'none'} s-{shape.stroke ?? 'none'}"
							cx={shape.cx}
							cy={shape.cy}
							r={shape.r}
							stroke-width={shape.line}
						/>
					{:else}
						<path
							class="f-{shape.fill ?? 'none'} s-{shape.stroke ?? 'none'}"
							d={shape.d}
							transform={shape.at
								? `translate(${shape.at.x} ${shape.at.y}) scale(${shape.at.s})`
								: undefined}
							stroke-width={shape.at ? (shape.line ?? 1) : shape.line}
							stroke-linecap="round"
							stroke-linejoin="round"
						/>
					{/if}
				{/each}
			{/if}
		</svg>
	</span>
</span>

<style>
	/*
	 * The pane: paper in the tile, edged in the room's colour, its top corners
	 * rounded and its foot running out of the tile, so it reads as more of
	 * the room than the tile has room for.
	 */
	.view {
		position: relative;
		display: block;
		flex: 1;
		align-self: stretch;
		min-height: 0;
		margin: 10px 0 -12px;
		overflow: hidden;
		background: var(--bg-elevated);
		border: 1px solid color-mix(in srgb, var(--room) 34%, var(--bg-elevated));
		border-bottom: 0;
		border-radius: 4px 4px 0 0;
		pointer-events: none;

		--v-ink: var(--room);
		--v-on: var(--on-room);
		--v-strong: color-mix(in srgb, var(--room) 46%, var(--bg-elevated));
		--v-soft: color-mix(in srgb, var(--room) 22%, var(--bg-elevated));
		--v-faint: color-mix(in srgb, var(--room) 11%, var(--bg-elevated));
		--v-paper: var(--bg-elevated);
		--v-edge: color-mix(in srgb, var(--room) 32%, var(--bg-elevated));
	}

	/*
	 * Behind the glass. The floor says where its window is (--vw, --vh) and
	 * where it has been moved to (--gx, --gy, --k); from those and the
	 * tile's own middle, how far the tile is from the middle of the window,
	 * and the view lags a little of that, no further than it has drawn.
	 */
	.scene {
		position: absolute;
		inset: calc(-1 * var(--depth));
		--dx: calc((var(--vw, 0px) / 2 - var(--gx, 0px) - var(--cx) * var(--k, 1)) / var(--k, 1));
		--dy: calc((var(--vh, 0px) / 2 - var(--gy, 0px) - var(--cy) * var(--k, 1)) / var(--k, 1));
		translate: clamp(calc(-1 * var(--depth)), calc(var(--dx) * 0.02), var(--depth))
			clamp(calc(-1 * var(--depth)), calc(var(--dy) * 0.02), var(--depth));
		transition:
			filter var(--motion-panel) var(--ease-soft),
			opacity var(--motion-panel) var(--ease-soft);
	}

	@media (prefers-reduced-motion: reduce) {
		.scene {
			translate: none;
		}
	}

	svg {
		display: block;
	}

	/* Shut: frosted, so there is something in there to see but not what. */
	.view[data-shut] .scene {
		filter: blur(2px);
		opacity: 0.6;
	}

	/* Not known yet: faint, neither frosted nor clear. */
	.view[data-pending] .scene {
		opacity: 0.4;
	}

	.f-none {
		fill: none;
	}
	.f-ink {
		fill: var(--v-ink);
	}
	.f-on {
		fill: var(--v-on);
	}
	.f-strong {
		fill: var(--v-strong);
	}
	.f-soft {
		fill: var(--v-soft);
	}
	.f-faint {
		fill: var(--v-faint);
	}
	.f-paper {
		fill: var(--v-paper);
	}
	.f-edge {
		fill: var(--v-edge);
	}
	.f-p1 {
		fill: color-mix(in srgb, var(--data-1) 70%, var(--bg-elevated));
	}
	.f-p2 {
		fill: color-mix(in srgb, var(--data-2) 70%, var(--bg-elevated));
	}
	.f-p3 {
		fill: color-mix(in srgb, var(--data-3) 70%, var(--bg-elevated));
	}
	.f-p4 {
		fill: color-mix(in srgb, var(--data-4) 70%, var(--bg-elevated));
	}
	.s-none {
		stroke: none;
	}
	.s-ink {
		stroke: var(--v-ink);
	}
	.s-edge {
		stroke: var(--v-edge);
	}
	.s-strong {
		stroke: var(--v-strong);
	}
	.s-p1 {
		stroke: color-mix(in srgb, var(--data-1) 80%, var(--bg-elevated));
	}
	.s-p2 {
		stroke: color-mix(in srgb, var(--data-2) 80%, var(--bg-elevated));
	}
	.s-p3 {
		stroke: color-mix(in srgb, var(--data-3) 80%, var(--bg-elevated));
	}
	.s-p4 {
		stroke: color-mix(in srgb, var(--data-4) 80%, var(--bg-elevated));
	}

	.land {
		fill: color-mix(in srgb, var(--c) 12%, var(--bg-elevated));
		stroke: color-mix(in srgb, var(--c) 45%, var(--bg-elevated));
	}
</style>
