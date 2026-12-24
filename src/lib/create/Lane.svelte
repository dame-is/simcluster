<!--
  What is on a track, drawn small: the strip in a module's heading on the
  music board in the Create room, so a folded module still shows what it plays. A
  drum machine's hits are marks on a row a sound, a tuned module's notes are
  bars as long as they last and as high as they are, a theremin's sweeps are
  lines, and a voice's take is its outline. A line crosses it where the tape
  is while it plays (--through, set on the rack by ./Studio.svelte).
-->
<script lang="ts">
	import { loopSteps, PADS, PIECES, type Tape, type Track } from './tape.ts';

	let { track, tape }: { track: Track; tape: Tape } = $props();

	const length = $derived(loopSteps(tape));

	/** How many rows there are and which one a pitch is on, counted from the top. */
	const rows = $derived.by(() => {
		if (track.kind === 'drums') return { count: PIECES.length, low: 0 };
		if (track.kind === 'pads') return { count: PADS.length, low: 0 };
		const pitches = track.notes.map((note) => note[1]);
		const low = pitches.length ? Math.min(...pitches) : 0;
		const high = pitches.length ? Math.max(...pitches) : 0;
		return { count: Math.max(6, high - low + 1), low };
	});

	const sweeps = $derived(
		(track.sweeps ?? []).map((points) =>
			points
				.map(([at, across], i) => `${i ? 'L' : 'M'}${at} ${(92 - across * 84).toFixed(1)}`)
				.join('')
		)
	);
</script>

<span class="lane" aria-hidden="true">
	<svg viewBox="0 0 {length} 100" preserveAspectRatio="none">
		{#if track.kind === 'theremin'}
			{#each sweeps as d, i (i)}
				<path {d} />
			{/each}
		{:else if track.kind === 'voice'}
			{#each track.peaks ?? [] as peak, i (i)}
				{const wide = $derived(length / (track.peaks?.length || 1))}
				<rect x={i * wide} y={50 - peak * 46} width={wide * 0.7} height={Math.max(2, peak * 92)} />
			{/each}
		{:else}
			{#each track.notes as [at, pitch, long], i (i)}
				{const high = $derived(100 / rows.count)}
				<rect
					x={at}
					y={100 - (pitch - rows.low + 1) * high}
					width={Math.max(0.5, Math.min(long, length - at) - 0.15)}
					height={Math.max(4, high - 2)}
					rx="0.3"
				/>
			{/each}
		{/if}
	</svg>
	<i class="head"></i>
</span>

<style>
	.lane {
		position: relative;
		display: block;
		min-width: 0;
		height: 28px;
		overflow: hidden;
		background:
			repeating-linear-gradient(
				to right,
				var(--well-edge) 0 1px,
				transparent 1px calc(100% / var(--bars, 2))
			),
			var(--well);
		border: var(--edge) solid var(--well-edge);
		border-radius: var(--radius-control);
	}

	svg {
		position: absolute;
		inset: 2px 0;
		width: 100%;
		height: calc(100% - 4px);
		fill: var(--ink);
	}

	path {
		fill: none;
		stroke: var(--ink);
		stroke-width: 2.5;
		stroke-linecap: round;
		stroke-linejoin: round;
		vector-effect: non-scaling-stroke;
	}

	/* Where the tape is. It is only there while the tape plays (.cr-board[data-playing]). */
	.head {
		position: absolute;
		top: 0;
		bottom: 0;
		left: calc(var(--through, 0) * 100%);
		display: none;
		width: 2px;
		background: var(--text-primary);
	}

	:global(.cr-board[data-playing]) .head {
		display: block;
	}
</style>
