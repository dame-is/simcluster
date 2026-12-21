<script lang="ts" generics="T">
	import { fmt } from './format.ts';

	/**
	 * One series of columns over time, drawn to the room's ink: a column for
	 * each item from a shared baseline, a few hairline gridlines, the tallest
	 * column's value at its tip and, if given, a dashed reference line with
	 * its name. Pointing at the chart, or stepping along it with the arrow
	 * keys once it has focus, shows one item in words. The numbers are
	 * also in a list or table on the same page: the chart never holds them
	 * alone.
	 */
	let {
		items,
		value,
		describe,
		label,
		ticks = [],
		reference,
		height = 180,
		unit = ''
	}: {
		items: readonly T[];
		value: (item: T) => number;
		/** The item in words, for the readout: "Dec 19 · @1v.lc · 1,707 likes". */
		describe: (item: T) => string;
		/** The chart in a sentence, for screen readers. */
		label: string;
		/** Marks along the bottom: the item's index and its label. */
		ticks?: { at: number; label: string }[];
		reference?: { value: number; label: string };
		height?: number;
		/** What the axis counts, after its top number ("likes"). */
		unit?: string;
	} = $props();

	let width = $state(0);
	let active = $state<number | null>(null);

	const LEFT = 44;
	const TOP = 22;
	const BOTTOM = 26;
	const plotW = $derived(Math.max(0, width - LEFT - 8));
	const plotH = $derived(height - TOP - BOTTOM);
	const values = $derived(items.map(value));
	const max = $derived(Math.max(1, ...values));

	/** Round gridline steps: 1, 2 or 5 times a power of ten, three or four of them. */
	const step = $derived.by(() => {
		const raw = max / 4;
		const power = 10 ** Math.floor(Math.log10(raw));
		return [1, 2, 5, 10].map((m) => m * power).find((s) => s >= raw) ?? power * 10;
	});
	const top = $derived(Math.ceil(max / step) * step);
	const grid = $derived(Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step));

	const slot = $derived(items.length ? plotW / items.length : 0);
	const gap = $derived(slot >= 6 ? 2 : slot >= 3 ? 1 : 0);
	const barW = $derived(Math.max(0.5, Math.min(24, slot - gap)));
	const y = (v: number) => TOP + plotH - (v / top) * plotH;
	const x = (i: number) => LEFT + i * slot + (slot - barW) / 2;

	/** A column with its data end rounded and its foot square on the baseline. */
	function column(i: number): string {
		const v = values[i];
		const h = Math.max(0, (v / top) * plotH);
		if (h <= 0) return '';
		const r = Math.min(4, barW / 2, h);
		const x0 = x(i);
		const x1 = x0 + barW;
		const y0 = TOP + plotH;
		const y1 = y0 - h;
		return `M${x0},${y0}V${y1 + r}Q${x0},${y1} ${x0 + r},${y1}H${x1 - r}Q${x1},${y1} ${x1},${y1 + r}V${y0}Z`;
	}

	const peak = $derived(values.indexOf(max));
	const short = (v: number) => (v >= 10_000 ? `${Math.round(v / 1000)}K` : fmt(v));

	function point(event: PointerEvent) {
		const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
		const i = Math.floor((event.clientX - box.left - LEFT) / slot);
		active = i >= 0 && i < items.length ? i : null;
	}

	function keys(event: KeyboardEvent) {
		const last = items.length - 1;
		const at = active ?? last;
		const next =
			event.key === 'ArrowLeft'
				? Math.max(0, at - 1)
				: event.key === 'ArrowRight'
					? Math.min(last, at + 1)
					: event.key === 'Home'
						? 0
						: event.key === 'End'
							? last
							: null;
		if (event.key === 'Escape') active = null;
		if (next === null) return;
		event.preventDefault();
		active = next;
	}

	const readout = $derived(active === null ? '' : describe(items[active]));
	const tipLeft = $derived(
		active === null ? 0 : Math.min(Math.max(x(active) + barW / 2, 90), Math.max(90, width - 90))
	);
</script>

<!--
	The chart reads as a slider to a screen reader: the arrow keys step from item to item and each
	one is read out in words. The drawing itself is hidden from them.
-->
<div
	class="chart"
	bind:clientWidth={width}
	style:height="{height}px"
	role="slider"
	tabindex="0"
	aria-label={label}
	aria-valuemin={1}
	aria-valuemax={Math.max(1, items.length)}
	aria-valuenow={(active ?? items.length - 1) + 1}
	aria-valuetext={describe(items[active ?? items.length - 1] ?? items[0])}
	onpointermove={point}
	onpointerleave={() => (active = null)}
	onkeydown={keys}
	onblur={() => (active = null)}
>
	{#if width}
		<svg {width} {height} aria-hidden="true">
			{#each grid as g (g)}
				<line class="grid" x1={LEFT} x2={LEFT + plotW} y1={y(g)} y2={y(g)} />
				<text class="axis" x={LEFT - 8} y={y(g)} dy="0.32em" text-anchor="end">{short(g)}</text>
			{/each}
			{#each ticks as tick (tick.at)}
				<text class="axis" x={LEFT + tick.at * slot} y={height - 8}>{tick.label}</text>
			{/each}
			{#each items as _, i (i)}
				<path class={['col', { dim: active !== null && active !== i }]} d={column(i)} />
			{/each}
			{#if reference}
				<line
					class="ref"
					x1={LEFT}
					x2={LEFT + plotW}
					y1={y(reference.value)}
					y2={y(reference.value)}
				/>
				<text class="ref-label" x={LEFT + plotW} y={y(reference.value) - 6} text-anchor="end">
					{reference.label}
				</text>
			{/if}
			{#if peak >= 0 && items.length}
				<text
					class="peak"
					x={Math.min(Math.max(x(peak) + barW / 2, LEFT + 20), LEFT + plotW - 20)}
					y={y(max) - 7}
					text-anchor="middle"
				>
					{fmt(max)}{unit ? ` ${unit}` : ''}
				</text>
			{/if}
		</svg>
		{#if active !== null}
			<p class="tip" style:left="{tipLeft}px" aria-hidden="true">{readout}</p>
		{/if}
	{/if}
</div>

<style>
	.chart {
		position: relative;
		width: 100%;
	}

	svg {
		display: block;
		overflow: visible;
	}

	.chart {
		touch-action: pan-y;
	}

	.chart:focus-visible {
		outline-offset: 4px;
	}

	.grid {
		stroke: var(--border-subtle);
		stroke-width: 1;
		shape-rendering: crispEdges;
	}

	.axis,
	.ref-label,
	.peak {
		font-family: var(--font-mono);
		letter-spacing: var(--mono-tracking);
		word-spacing: var(--mono-word);
		font-variation-settings: var(--mono-axes);
		font-size: 10px;
		fill: var(--text-tertiary);
		font-variant-numeric: tabular-nums;
	}

	.peak {
		font-weight: 600;
		fill: var(--text-secondary);
	}

	/*
	 * A halo in the colour behind the chart keeps the line's name readable where
	 * it crosses a column: the page's, or a card's when the chart is on one.
	 */
	.ref-label,
	.peak {
		paint-order: stroke;
		stroke: var(--behind, var(--bg-primary));
		stroke-width: 4px;
		stroke-linejoin: round;
	}

	.ref-label {
		fill: var(--text-secondary);
	}

	.col {
		fill: var(--room);
		transition: opacity var(--motion-quick) var(--ease-soft);
	}

	.col.dim {
		opacity: 0.45;
	}

	.ref {
		stroke: var(--text-secondary);
		stroke-width: 1.5;
		stroke-dasharray: 6 4;
	}

	.tip {
		position: absolute;
		top: -10px;
		z-index: 1;
		max-width: 260px;
		padding: 6px 9px;
		font-size: 0.82rem;
		font-weight: 600;
		line-height: 1.3;
		color: var(--text-primary);
		white-space: nowrap;
		pointer-events: none;
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-medium);
		border-radius: var(--radius-control);
		box-shadow: var(--shadow-pop);
		transform: translate(-50%, -100%);
	}

	@media (prefers-reduced-motion: reduce) {
		.col {
			transition: none;
		}
	}
</style>
