<script lang="ts">
	import { untrack } from 'svelte';
	import { activeWords, lookOf } from '#lib/simcluster/active.ts';
	import { clusterPulse } from '#lib/simcluster/pulse.svelte.ts';
	import { dayLine, place, sparkPaths, thinRuns, topOf } from '#lib/simcluster/spark.ts';
	import Roll from '#lib/ui/Roll.svelte';
	import { roaming } from './roaming.svelte.ts';

	/**
	 * How many of the cluster's accounts are active now, as a second line on
	 * the button a menu of who is around opens from: Home's (Around.svelte)
	 * and the minimap's corner while it is folded (MinimapCorner.svelte). It
	 * is the menu's tile shrunk to a line, and ActiveNow.svelte says what is
	 * counted and how each state looks.
	 *
	 * The day is asked for seldom, since a pixel of a line this short is about
	 * half an hour. A menu that opens over it asks sooner, and this draws what
	 * that reads. The dot keeps still, unlike the tile's: it is on the screen
	 * all the while a page is. If the count couldn't be read at all, nothing
	 * is drawn until a later read works.
	 *
	 * The button lays itself out as a grid with its dot in the first column,
	 * and this takes the rest of the second row.
	 */

	/** The line's box, with room at the top for the dot. */
	const H = 14;
	const PAD = 3;
	/** Kept clear at the right for the dot at the end. */
	const END = 3;

	const pulse = $derived(clusterPulse.value);
	const look = $derived(lookOf(pulse, clusterPulse.error !== null));
	const time = (at: number) =>
		new Date(at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

	/** The day, by the database's clock: up to the pulse, or the last sample. */
	const day = $derived.by(() => {
		const samples = clusterPulse.day ?? [];
		const now = pulse?.at ?? samples.at(-1)?.at ?? 0;
		return dayLine(samples, pulse, now);
	});
	/** A line wants two points at least. */
	const drawn = $derived(day.points.length > 1);
	/** Whether the day is still on its way for the first time. */
	const coming = $derived(!clusterPulse.day && !clusterPulse.dayError);
	let width = $state(0);
	const frame = $derived({ width: Math.max(0, width - END), height: H, pad: PAD });
	const top = $derived(topOf(day.points));
	/** About one sample to every two pixels. */
	const paths = $derived(
		drawn && width ? sparkPaths(thinRuns(day.points, frame.width / 2), day.span, frame, top) : null
	);
	const end = $derived(
		drawn && width ? place(day.points[day.points.length - 1], day.span, frame, top) : null
	);

	/** For a screen reader: the count, and why it isn't now when it isn't. */
	const said = $derived(
		!pulse
			? ''
			: activeWords(pulse) +
					(look === 'stale'
						? ', which may be behind'
						: look === 'behind'
							? `, as of ${time(pulse.at)}`
							: '')
	);

	// Watched for as long as this is drawn: the count each minute, the day seldom.
	$effect(() => untrack(() => clusterPulse.watch({ day: 'seldom' })));

	/** Light the circles on Home's floor while this is pointed at (./roaming.svelte.ts). */
	function pointing(node: HTMLElement) {
		const on = () => (roaming.lit = true);
		const off = () => (roaming.lit = false);
		node.addEventListener('pointerenter', on);
		node.addEventListener('pointerleave', off);
		return () => {
			node.removeEventListener('pointerenter', on);
			node.removeEventListener('pointerleave', off);
			off();
		};
	}
</script>

{#if look !== 'trouble'}
	<span
		class="active"
		data-state={look}
		title="Accounts in the cluster that posted, liked, followed or otherwise made a record on Bluesky in the last half hour, and the same over the past 24 hours."
		{@attach pointing}
	>
		{#if pulse}
			<span class="count mono" aria-hidden="true">
				<strong><Roll value={pulse.active} /></strong> active
			</span>
			<span class="sr-only">. {said}</span>
			{#if drawn || coming}
				<span class="spark" aria-hidden="true" bind:clientWidth={width}>
					{#if paths && end}
						<svg {width} height={H}>
							<path class="area" d={paths.area} />
							<path class="line" d={paths.line} pathLength="1" />
							<circle class="now" cx={end.x} cy={end.y} r="2.5" />
						</svg>
					{:else if coming}
						<i class="bone" data-shape="block" style:--bone-h="10px"></i>
					{/if}
				</span>
			{/if}
		{:else}
			<i class="bone" style:--bone-w="4.4em" aria-hidden="true"></i>
			<i class="bone wide" data-shape="block" style:--bone-h="10px" aria-hidden="true"></i>
			<span class="sr-only">. Counting who is active in the cluster</span>
		{/if}
	</span>
{/if}

<style>
	/* The button's second row, from under its words to its edge (the button's grid is its own). */
	.active {
		grid-column: 2 / -1;
		display: flex;
		align-items: center;
		gap: 7px;
		min-width: 0;
		height: 14px;
	}

	.count {
		font-size: calc(0.74rem * var(--mono-scale));
		font-weight: 500;
		color: var(--text-tertiary);
	}

	.count strong {
		font-weight: 700;
		color: var(--text-primary);
	}

	.active:is([data-state='stale'], [data-state='behind']) .count strong {
		color: var(--text-tertiary);
	}

	/*
	 * The line is drawn over its box and is no part of its width, so the button
	 * is as wide as its words need and no wider for a line drawn a moment ago.
	 */
	.spark {
		position: relative;
		flex: 1;
		min-width: 44px;
		height: 14px;
	}

	.spark svg {
		position: absolute;
		inset: 0;
		overflow: visible;
	}

	.spark .bone {
		margin-top: 2px;
	}

	.bone.wide {
		flex: 1;
		width: auto;
		min-width: 44px;
	}

	.line {
		fill: none;
		stroke: var(--text-tertiary);
		stroke-width: 1.25;
		stroke-linejoin: round;
		stroke-linecap: round;
		stroke-dasharray: 1;
		animation: draw 0.9s var(--ease-soft) both;
	}

	.area {
		fill: var(--text-tertiary);
		fill-opacity: 0.1;
		animation: wash 0.9s var(--ease-soft) both;
	}

	@keyframes draw {
		from {
			stroke-dashoffset: 1;
		}

		to {
			stroke-dashoffset: 0;
		}
	}

	@keyframes wash {
		from {
			fill-opacity: 0;
		}
	}

	/* Ringed in the paper under it, which is the button's, so the line stops short of it. */
	.now {
		fill: var(--status-live);
		stroke: var(--bg-elevated);
		stroke-width: 1.5;
		transition: stroke var(--motion-quick) var(--ease-soft);
	}

	/* Stale or behind: a ring, not a dot, so it doesn't read as on. */
	.active:is([data-state='stale'], [data-state='behind']) .now {
		fill: var(--bg-elevated);
		stroke: var(--text-faint);
		transition: fill var(--motion-quick) var(--ease-soft);
	}

	/* The button's paper changes when it is pointed at (.btn in src/app.css), and the dot's goes with it. */
	@media (hover: hover) {
		:global(.btn:hover) .active .now {
			stroke: var(--bg-secondary);
		}

		:global(.btn:hover) .active:is([data-state='stale'], [data-state='behind']) .now {
			fill: var(--bg-secondary);
			stroke: var(--text-faint);
		}
	}
</style>
