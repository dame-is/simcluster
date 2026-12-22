<!--
  The replay's bar, under the map: the past week, with the cluster's
  activity line (members active, every five minutes), the stretch before
  that line starts, any outage the consumer's stream missed, a line at each
  midnight (UTC), and the playhead. Drag or click it, or use the arrow
  keys, to move through the week; Play moves the playhead on its own.

  It draws and reports; the player (replay.svelte.ts) keeps the time.
-->
<script lang="ts">
	import {
		beforeLine,
		keyStep,
		linePath,
		midnightsIn,
		momentText,
		outagesIn,
		SPEEDS,
		tickText,
		type Outage,
		type Sample,
		type Span,
		type Speed
	} from '#lib/map/replay.ts';

	let {
		span,
		samples,
		outages,
		lineError,
		hourError,
		at,
		playing,
		speed,
		reading,
		onSeek,
		onPlay,
		onSpeed,
		onLive
	}: {
		span: Span;
		samples: readonly Sample[] | null;
		outages: readonly Outage[] | null;
		lineError: string | null;
		/** Why the hour at the playhead didn't load, if it didn't: playing stops there. */
		hourError: string | null;
		at: number;
		playing: boolean;
		speed: Speed;
		/** Whether the hour at the playhead is still being read. */
		reading: boolean;
		onSeek: (t: number) => void;
		onPlay: (on: boolean) => void;
		onSpeed: (id: string) => void;
		onLive: () => void;
	} = $props();

	/** The box the line is drawn in; the SVG stretches it to the bar. */
	const W = 1000;
	const H = 100;

	const length = $derived(span.to - span.from);
	const pct = (t: number) => ((t - span.from) / length) * 100;
	const top = $derived(Math.max(1, ...(samples ?? []).map((s) => s.active)) * 1.1);
	const path = $derived(samples ? linePath(samples, span, W, H, top) : '');
	const before = $derived(samples ? beforeLine(samples, span) : null);
	const gaps = $derived(outages ? outagesIn(outages, span) : []);
	const midnights = $derived(midnightsIn(span));

	let track = $state<HTMLElement>();
	let dragging = false;

	function timeAt(clientX: number): number {
		if (!track) return at;
		const box = track.getBoundingClientRect();
		const f = Math.min(1, Math.max(0, (clientX - box.left) / Math.max(1, box.width)));
		return span.from + f * length;
	}

	function down(event: PointerEvent) {
		if (event.button !== 0) return;
		dragging = true;
		track?.setPointerCapture(event.pointerId);
		onSeek(timeAt(event.clientX));
	}

	function move(event: PointerEvent) {
		if (dragging) onSeek(timeAt(event.clientX));
	}

	function up(event: PointerEvent) {
		dragging = false;
		if (track?.hasPointerCapture(event.pointerId)) track.releasePointerCapture(event.pointerId);
	}

	function key(event: KeyboardEvent) {
		// With one of these held it is the browser's shortcut, such as Alt+Left for Back.
		if (event.altKey || event.ctrlKey || event.metaKey) return;
		const step = keyStep(event.key, event.shiftKey);
		if (step === null) return;
		event.preventDefault();
		onSeek(step === 'start' ? span.from : step === 'end' ? span.to : at + step);
	}
</script>

<section class="nx-timeline" aria-label="Replay of the past week">
	<div class="nx-tl-controls">
		<button
			type="button"
			class="btn"
			data-size="small"
			aria-label={playing ? 'Pause the replay' : 'Play the replay'}
			onclick={() => onPlay(!playing)}
		>
			{playing ? 'Pause' : 'Play'}
		</button>
		<label class="nx-select">
			<span class="sr-only">Replay speed</span>
			<select class="field" value={speed.id} onchange={(e) => onSpeed(e.currentTarget.value)}>
				{#each SPEEDS as s (s.id)}
					<option value={s.id}>{s.label}</option>
				{/each}
			</select>
		</label>
		<span class="mono nx-tl-time">{momentText(at)}</span>
		{#if reading}
			<span class="nx-tl-note">reading this hour…</span>
		{:else if lineError}
			<span class="nx-tl-note">{lineError}</span>
		{/if}
		<button type="button" class="btn nx-tl-live" data-size="small" onclick={onLive}>
			Back to live
		</button>
	</div>
	{#if hourError}
		<p class="nx-tl-failed" role="status">{hourError}</p>
	{/if}

	<div
		bind:this={track}
		class="nx-tl-track"
		role="slider"
		tabindex="0"
		aria-label="Moment replayed"
		aria-valuemin={span.from}
		aria-valuemax={span.to}
		aria-valuenow={Math.round(at)}
		aria-valuetext={momentText(at)}
		onpointerdown={down}
		onpointermove={move}
		onpointerup={up}
		onpointercancel={up}
		onkeydown={key}
	>
		{#if before}
			<div
				class="nx-tl-band"
				data-kind="none"
				style:left="{pct(before.from)}%"
				style:width="{pct(before.to) - pct(before.from)}%"
				title="No activity line before {momentText(before.to)}"
			>
				<span>No activity line yet</span>
			</div>
		{/if}
		{#each gaps as gap (gap.started)}
			<div
				class="nx-tl-band"
				data-kind="outage"
				style:left="{pct(gap.started)}%"
				style:width="{Math.max(0.3, pct(gap.ended) - pct(gap.started))}%"
				title="Outage: {momentText(gap.started)} to {momentText(gap.ended)}{gap.note
					? `. ${gap.note}`
					: ''}"
			>
				<span>Outage</span>
			</div>
		{/each}
		{#each midnights as m (m)}
			<i class="nx-tl-day" style:left="{pct(m)}%"></i>
		{/each}
		<svg viewBox="0 0 {W} {H}" preserveAspectRatio="none" aria-hidden="true">
			<path class="nx-tl-line" d={path} vector-effect="non-scaling-stroke" />
		</svg>
		<i class="nx-tl-played" style:width="{pct(at)}%"></i>
		<i class="nx-tl-head" style:left="{pct(at)}%"></i>
	</div>
	<div class="nx-tl-days" aria-hidden="true">
		{#each midnights as m (m)}
			<span style:left="{pct(m)}%">{tickText(m)}</span>
		{/each}
	</div>
</section>
