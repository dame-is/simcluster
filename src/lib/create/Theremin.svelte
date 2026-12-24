<!--
  The theremin on the music board in the Create room: a pad to slide a finger or a
  mouse over. Across is the pitch, low on the left and two octaves higher on
  the right, and up is the loudness. Kept to the scale, the pitch steps from
  note to note and the pad is ruled where the notes are; let off it, the
  pitch goes wherever the finger does.

  While the tape records, a slide is written as one sweep, which the strip
  in the module's heading draws. With the keyboard, the arrow keys move the mark and
  Space or Enter sounds it for as long as it is held.
-->
<script lang="ts">
	import { prefersReducedMotion } from 'svelte/motion';
	import Switch from '#lib/ui/Switch.svelte';
	import Knob from './Knob.svelte';
	import Section from './Section.svelte';
	import type { Slide } from './sounds.ts';
	import { studio } from './studio.svelte.ts';
	import { midiOf, SCALES, THEREMIN_TONES, type ThereminTone, type Track } from './tape.ts';

	let { track }: { track: Track } = $props();

	const tape = $derived(studio.tape);

	/** Where each note of the scale is across the pad, which is two octaves wide. */
	const rules = $derived.by(() => {
		const size = SCALES[tape.scale].steps.length;
		return Array.from({ length: size * 2 + 1 }, (_, degree) => ({
			at: (midiOf(tape, degree, 0) - midiOf(tape, 0, 0)) / 24,
			root: degree % size === 0
		}));
	});

	let pad = $state<HTMLElement>();
	let slide: Slide | null = null;
	let sounding = $state(false);
	/** Where the mark is, from 0 to 1 each way. */
	let at = $state({ x: 0.5, y: 0.5 });

	function place(event: PointerEvent) {
		const box = pad!.getBoundingClientRect();
		at = {
			x: Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)),
			y: Math.min(1, Math.max(0, 1 - (event.clientY - box.top) / box.height))
		};
	}

	function begin() {
		slide?.close();
		slide = studio.slide(track.id, at.x, at.y);
		sounding = true;
	}

	function end() {
		slide?.close();
		slide = null;
		sounding = false;
	}

	function down(event: PointerEvent) {
		if (event.button !== 0) return;
		event.preventDefault();
		pad?.setPointerCapture(event.pointerId);
		pad?.focus();
		place(event);
		begin();
	}

	function move(event: PointerEvent) {
		if (!slide || !pad?.hasPointerCapture(event.pointerId)) return;
		place(event);
		slide.move(at.x, at.y);
	}

	function key(event: KeyboardEvent) {
		const by: Record<string, [number, number]> = {
			ArrowLeft: [-0.04, 0],
			ArrowRight: [0.04, 0],
			ArrowUp: [0, 0.06],
			ArrowDown: [0, -0.06]
		};
		if (event.key in by) {
			event.preventDefault();
			const [x, y] = by[event.key];
			at = { x: Math.min(1, Math.max(0, at.x + x)), y: Math.min(1, Math.max(0, at.y + y)) };
			slide?.move(at.x, at.y);
		} else if (event.key === ' ' || event.key === 'Enter') {
			event.preventDefault();
			if (!event.repeat) begin();
		}
	}

	function keyUp(event: KeyboardEvent) {
		if (event.key === ' ' || event.key === 'Enter') end();
	}

	// A figure on the computer's keyboard sounds a place across the pad, low to high, for as long as it is held.
	$effect(() =>
		studio.plays(track.id, (figure) => {
			at = { x: figure / 9, y: at.y };
			begin();
			return end;
		})
	);

	// The sound stops if the pad goes away while it is held.
	$effect(() => () => slide?.close());

	const RANGES = [
		{ id: '0', name: 'Low' },
		{ id: '1', name: 'Middle' },
		{ id: '2', name: 'High' }
	] as const;
	const share = (value: number) => `${value} in 100`;
</script>

<Section name="Pad">
	<div
		class="pad cr-well"
		bind:this={pad}
		role="slider"
		tabindex="0"
		data-keeps-space
		aria-label="{track.name}: left and right for pitch, up and down for loudness, Space to sound it"
		aria-valuemin={0}
		aria-valuemax={100}
		aria-valuenow={Math.round(at.x * 100)}
		aria-valuetext="Pitch {Math.round(at.x * 100)} in 100, loudness {Math.round(at.y * 100)} in 100"
		data-sounding={sounding || undefined}
		data-still={prefersReducedMotion.current || undefined}
		style:--x={at.x}
		style:--y={at.y}
		onpointerdown={down}
		onpointermove={move}
		onpointerup={end}
		onpointercancel={end}
		onkeydown={key}
		onkeyup={keyUp}
		onblur={end}
	>
		{#if track.snap !== false}
			{#each rules as rule (rule.at)}
				<i class="rule" data-root={rule.root || undefined} style:left="{rule.at * 100}%"></i>
			{/each}
		{/if}
		<i class="mark"></i>
		<span class="cr-name mono low">Lower</span>
		<span class="cr-name mono high">Higher</span>
		<span class="cr-name mono loud">Louder</span>
	</div>
</Section>

<Section name="Sound">
	<div class="cr-row">
		<div class="cr-set">
			<span class="cr-name mono" id="{track.id}-range">Range</span>
			<Switch
				options={RANGES}
				value={String(track.range ?? 1) as '0' | '1' | '2'}
				pick={(id) => studio.tune(track.id, { range: Number(id) as 0 | 1 | 2 })}
				labelledby="{track.id}-range"
			/>
		</div>
		<div class="cr-set">
			<span class="cr-name mono" id="{track.id}-tone">Tone</span>
			<Switch
				options={THEREMIN_TONES}
				value={track.tone ?? 'soft'}
				pick={(tone: ThereminTone) => studio.tune(track.id, { tone })}
				labelledby="{track.id}-tone"
			/>
		</div>
		<button
			class="cr-cap"
			type="button"
			aria-pressed={track.snap !== false}
			onclick={() => studio.tune(track.id, { snap: track.snap === false })}
		>
			Keep to the scale
		</button>
		<Knob
			label="Wobble"
			value={track.vib ?? 35}
			text={share}
			rest={35}
			onstart={() => studio.mark()}
			oninput={(vib) => studio.tune(track.id, { vib }, false)}
		/>
	</div>
</Section>

<style>
	.pad {
		position: relative;
		height: 220px;
		overflow: hidden;
		cursor: crosshair;
		/* A slide over the pad plays it, and does not move the page. */
		touch-action: none;
		user-select: none;
	}

	.rule {
		position: absolute;
		top: 0;
		bottom: 0;
		width: 1px;
		background: color-mix(in srgb, var(--ink) 26%, var(--well));
	}

	.rule[data-root] {
		width: 2px;
		background: color-mix(in srgb, var(--ink) 60%, var(--well));
	}

	/* Where the finger is: a ring that fills and grows while it sounds. */
	.mark {
		position: absolute;
		top: calc((1 - var(--y)) * 100%);
		left: calc(var(--x) * 100%);
		width: 26px;
		height: 26px;
		margin: -13px;
		pointer-events: none;
		border: 3px solid var(--ink);
		border-radius: 50%;
		transition:
			scale var(--motion-quick) var(--ease-soft),
			background var(--motion-quick) var(--ease-soft);
	}

	.pad[data-sounding] .mark {
		background: var(--ink);
		scale: calc(0.9 + var(--y) * 0.9);
	}

	.pad[data-still] .mark {
		transition: none;
		scale: none;
	}

	.cr-name {
		position: absolute;
		pointer-events: none;
	}

	.low {
		bottom: 6px;
		left: 8px;
	}

	.high {
		right: 8px;
		bottom: 6px;
	}

	.loud {
		top: 6px;
		left: 8px;
	}

	@media (max-width: 760px) {
		.pad {
			height: 240px;
		}
	}
</style>
