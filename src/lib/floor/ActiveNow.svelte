<script lang="ts">
	import { resolve } from '$app/paths';
	import { activeWords, lookOf } from '#lib/simcluster/active.ts';
	import { clusterPulse } from '#lib/simcluster/pulse.svelte.ts';
	import {
		dayLine,
		extremes,
		nearest,
		place,
		sparkPaths,
		thinRuns,
		topOf
	} from '#lib/simcluster/spark.ts';
	import { fold } from '#lib/ui/motion.ts';
	import Roll from '#lib/ui/Roll.svelte';
	import { roaming } from './roaming.svelte.ts';

	/**
	 * How many of the cluster's accounts are active now, in a menu of who is
	 * around: the number, how many there are in all under it, and beside it a
	 * line of the same count over the past 24 hours, ending on now. The whole
	 * of it is a way to the Map, whose live layer opens on the same count and
	 * draws what they are doing.
	 *
	 * Who is around is who has this site open. This is the cluster at large:
	 * how many of the accounts with the simcluster or simfriends label made a
	 * record on Bluesky in the last half hour (posted, liked, followed and
	 * so on), as the cluster's database counts them. One reading serves
	 * every menu on the page (src/lib/simcluster/pulse.svelte.ts), and the
	 * buttons the menus open from, which show the same count as one small
	 * line (ActiveLine.svelte). While this is on the screen the day is read
	 * as often as there is something new in it; a button alone asks for it
	 * seldom.
	 *
	 * The line runs from nought at its foot to the day's peak at its top, so
	 * its shape shows; how much of the cluster that is, is the number under
	 * the count. It is broken where the database took no samples
	 * (src/lib/simcluster/spark.ts). Pointing along it reads it: the words
	 * over it say how many there were at that time, and a hair marks the
	 * place. The day's low and high are in its label, for a screen reader.
	 *
	 * The dot at the line's end is now, and has a shape for each state as
	 * well as a colour, as the Map's live button has, since the site's status
	 * colours are close to some palettes' room colours: filled and beating
	 * while the count is fresh, and a hollow ring when it is stale, behind,
	 * or couldn't be read. A stale count is greyed, and a line folds out under
	 * it to say so; for one that couldn't be read again, it says when the
	 * count is from, so an old number is not taken for now.
	 *
	 * On Home the same count walks the floor as circles (Roamers.svelte).
	 * Pointing at this, or reaching it with Tab, lights them up in the colour
	 * of its dot, so the two can be seen to be one (./roaming.svelte.ts).
	 */
	let {
		onjump
	}: {
		/** After it is pressed: to put away what it was in. */
		onjump?: () => void;
	} = $props();

	/** The line's box: as tall as the number and the words under it, with room at the top for the dot. */
	const H = 34;
	const PAD = 6;
	/** Kept clear at the right for the dot at the end. */
	const END = 5;

	const pulse = $derived(clusterPulse.value);
	const failed = $derived(clusterPulse.error !== null);
	const stale = $derived(pulse !== null && !pulse.fresh);
	const look = $derived(lookOf(pulse, failed));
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
	let width = $state(0);
	const frame = $derived({ width: Math.max(0, width - END), height: H, pad: PAD });
	const top = $derived(topOf(day.points));
	/** About one sample to every three pixels: the points drawn, and those the pointer reads. */
	const runs = $derived(thinRuns(day.points, frame.width / 3));
	const shown = $derived(runs.flat());
	const paths = $derived(drawn && width ? sparkPaths(runs, day.span, frame, top) : null);
	const end = $derived(
		drawn && width ? place(day.points[day.points.length - 1], day.span, frame, top) : null
	);
	const range = $derived(extremes(day.points));

	/** The point being read off the line, while the pointer is on it. */
	let read = $state<{ at: number; active: number } | null>(null);
	const readAt = $derived(read ? place(read, day.span, frame, top) : null);

	function point(event: PointerEvent) {
		if (!drawn || !frame.width) return;
		const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
		const share = Math.min(1, Math.max(0, (event.clientX - box.left) / frame.width));
		read = nearest(shown, day.span.from + share * (day.span.to - day.span.from));
	}

	/** Only when the count isn't now: why. */
	const note = $derived(
		!pulse
			? failed
				? 'couldn’t count them just now'
				: null
			: stale
				? 'may be behind'
				: failed
					? `as of ${time(pulse.at)}`
					: null
	);
	const said = $derived(
		[
			!pulse
				? failed
					? 'Couldn’t count who is active in the cluster'
					: 'Counting who is active in the cluster'
				: activeWords(pulse),
			range &&
				drawn &&
				`Over the past day, between ${range.low.active.toLocaleString()} at ${time(range.low.at)} and ${range.high.active.toLocaleString()} at ${time(range.high.at)}`,
			stale && 'Stale: the cluster’s database hasn’t heard from its stream for a few minutes',
			pulse && failed && !stale && `As of ${time(pulse.at)}: reading it again failed`,
			'Open the Map, live'
		]
			.filter(Boolean)
			.join('. ')
	);

	/** Point out Home's circles while this is pointed at or focused, and stop when it goes. */
	function pointing(node: HTMLElement) {
		const on = () => (roaming.lit = true);
		const off = () => (roaming.lit = false);
		const events = [
			['pointerenter', on],
			['focus', on],
			['pointerleave', off],
			['blur', off]
		] as const;
		for (const [name, act] of events) node.addEventListener(name, act);
		return () => {
			for (const [name, act] of events) node.removeEventListener(name, act);
			off();
		};
	}

	/**
	 * Watch the count while this is on the screen: while the menu, sheet or
	 * card it is in is open, and not scrolled out of sight within it.
	 */
	function watching(node: HTMLElement) {
		let stop: (() => void) | null = null;
		const seen = new IntersectionObserver((entries) => {
			if (entries.at(-1)?.isIntersecting) stop ??= clusterPulse.watch();
			else {
				stop?.();
				stop = null;
			}
		});
		seen.observe(node);
		return () => {
			seen.disconnect();
			stop?.();
		};
	}
</script>

<a
	class="active"
	href={resolve('/map')}
	data-state={look}
	aria-label={said}
	title="Accounts in the cluster that posted, liked, followed or otherwise made a record on Bluesky in the last half hour, and the same over the past 24 hours. On Home, each is a circle walking between the rooms. Opens the Map’s live layer."
	onclick={onjump}
	{@attach watching}
	{@attach pointing}
>
	<span class="label" aria-hidden="true">
		{#if read}
			<strong class="mono">{read.active.toLocaleString()}</strong> at {time(read.at)}
		{:else}
			{#if !paths}<i class="live" data-looking={look === 'reading' || undefined}></i>{/if}
			Active in the cluster
			<span class="when mono">24h</span>
		{/if}
	</span>
	<span class="figure" aria-hidden="true">
		{#if pulse}
			<strong class="n"><Roll value={pulse.active} /></strong>
			<span class="of mono">of {pulse.members.toLocaleString()}</span>
		{:else if !failed}
			<i class="bone" style:--bone-w="2.2em"></i>
		{/if}
	</span>
	<span
		class="spark"
		aria-hidden="true"
		bind:clientWidth={width}
		onpointermove={point}
		onpointerleave={() => (read = null)}
	>
		{#if paths && end}
			<svg {width} height={H}>
				<path class="area" d={paths.area} />
				<line class="base" x1="0" x2={frame.width} y1={H - 0.5} y2={H - 0.5} />
				<path class="line" d={paths.line} pathLength="1" />
				{#if readAt}
					<line class="hair" x1={readAt.x} x2={readAt.x} y1="0" y2={H} />
					<circle class="mark" cx={readAt.x} cy={readAt.y} r="3" />
				{/if}
				<circle class="now" cx={end.x} cy={end.y} r="3.5" />
			</svg>
		{:else if look === 'reading' || (!clusterPulse.day && !clusterPulse.dayError)}
			<i class="bone" data-shape="block" style:--bone-h="{H - 8}px"></i>
		{/if}
	</span>
	<svg class="go" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
		<path d="M3 8h9.5M9 4.5 12.5 8 9 11.5" fill="none" stroke="currentColor" stroke-width="1.5" />
	</svg>
	{#if note}
		<span class="note mono" aria-hidden="true" transition:fold>{note}</span>
	{/if}
</a>

<style>
	/*
	 * A stat tile, small: what it is on top, the number and the line under
	 * it side by side, and the arrow at the end of both.
	 */
	.active {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		grid-template-areas:
			'label label go'
			'figure spark go'
			'note note note';
		align-items: center;
		gap: 2px 12px;
		padding: 6px 8px 8px;
		color: inherit;
		text-decoration: none;
		border-radius: var(--radius-control);
	}

	@media (hover: hover) {
		.active:hover {
			background: var(--bg-secondary);
		}
	}

	.label {
		grid-area: label;
		display: flex;
		align-items: baseline;
		gap: 6px;
		min-width: 0;
		font-size: 0.82rem;
		line-height: 1.3;
		color: var(--text-secondary);
		white-space: nowrap;
	}

	.label strong {
		color: var(--text-primary);
	}

	.when {
		margin-left: auto;
		font-size: calc(0.7rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	.figure {
		grid-area: figure;
		display: grid;
		justify-items: start;
		min-width: 2.2em;
		line-height: 1.1;
	}

	/* The count in the site's own face, with its own figures: it stands alone, it lines up with nothing. */
	.n {
		font-size: 1.4rem;
		font-weight: 700;
		letter-spacing: -0.01em;
	}

	.of {
		font-size: calc(0.7rem * var(--mono-scale));
		color: var(--text-tertiary);
		white-space: nowrap;
	}

	/* A stale count is greyed, as on the Map. */
	.active[data-state='stale'] .n {
		color: var(--text-tertiary);
	}

	.spark {
		grid-area: spark;
		position: relative;
		display: flex;
		align-items: center;
		min-width: 0;
		height: 34px;
		cursor: crosshair;
	}

	.spark svg {
		display: block;
		overflow: visible;
	}

	.spark .bone {
		width: 100%;
	}

	/* The line: thin and quiet, the data and nothing else; the now at its end is the one thing in colour. */
	.line {
		fill: none;
		stroke: var(--text-tertiary);
		stroke-width: 1.5;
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

	.base {
		stroke: var(--border-subtle);
		stroke-width: 1;
	}

	/* Drawn in from the left each time it comes to be shown, and the wash under it comes up with it. */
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

	.hair {
		stroke: var(--text-tertiary);
		stroke-width: 1;
	}

	.mark {
		fill: var(--text-primary);
		stroke: var(--bg-elevated);
		stroke-width: 2;
	}

	.now {
		fill: var(--status-live);
		stroke: var(--bg-elevated);
		stroke-width: 2;
		transform-box: fill-box;
		transform-origin: center;
	}

	.active[data-state='live'] .now {
		animation: beat 2.4s var(--ease-soft) 0.9s infinite;
	}

	/* Stale, behind or failed: a ring, not a dot, so it doesn't read as on. */
	.active:is([data-state='stale'], [data-state='behind'], [data-state='trouble']) .now {
		fill: var(--bg-elevated);
		stroke: var(--text-faint);
		stroke-width: 1.5;
	}

	.active[data-state='trouble'] .now {
		stroke: var(--danger);
	}

	@keyframes beat {
		50% {
			transform: scale(1.3);
		}
	}

	/* Without a line to end on, the state is a dot before the words. */
	.live {
		flex: none;
		align-self: center;
		width: 8px;
		height: 8px;
		background: var(--status-live);
		border-radius: 50%;
	}

	.active:is([data-state='stale'], [data-state='behind'], [data-state='trouble']) .live {
		color: var(--text-faint);
		background: none;
		box-shadow: inset 0 0 0 1.5px currentColor;
	}

	.active[data-state='trouble'] .live {
		color: var(--danger);
	}

	.note {
		grid-area: note;
		font-size: calc(0.74rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	.go {
		grid-area: go;
		color: var(--text-tertiary);
	}

	@media (hover: hover) {
		.active:hover .go {
			color: var(--text-secondary);
		}
	}
</style>
