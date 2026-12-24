<!--
  The strings on the music board in the Create room: six strings tuned to a chord
  of the tape's scale, to sweep a finger or a mouse across. Each string a
  sweep crosses is plucked as it is crossed, so a fast sweep is a strum and
  a slow one picks the notes out. With the keyboard, a string that has the
  focus is plucked with Enter or Space.
-->
<script lang="ts">
	import Switch from '#lib/ui/Switch.svelte';
	import Knob from './Knob.svelte';
	import Notes from './Notes.svelte';
	import Pager from './Pager.svelte';
	import { Pages } from './pager.svelte.ts';
	import Section from './Section.svelte';
	import { studio } from './studio.svelte.ts';
	import { baseOf, midiOf, nameOf, NOTE_NAMES, PATCHES, SCALES, type Track } from './tape.ts';

	let { track }: { track: Track } = $props();

	const tape = $derived(studio.tape);
	const size = $derived(SCALES[tape.scale].steps.length);
	const pages = new Pages();
	let placing = $state(false);

	/** The chord the strings are tuned to, by the step of the scale it is built on. */
	let chord = $state(0);
	const root = $derived(Math.min(chord, size - 1));
	const chords = $derived(
		Array.from({ length: size }, (_, degree) => ({
			id: String(degree),
			name: NOTE_NAMES[((midiOf(tape, degree, 0) % 12) + 12) % 12]
		}))
	);
	const strings = $derived(
		[0, 2, 4, size, size + 2, size + 4].map((up) => {
			const degree = root + up;
			return { degree, name: nameOf(tape, degree, baseOf(track)) };
		})
	);

	/** How many times each string has been plucked, so its shake starts again each time. */
	let rung = $state([0, 0, 0, 0, 0, 0]);

	function pluck(i: number, loud = 0.75) {
		const string = strings[i];
		if (!string) return;
		studio.hit(track.id, string.degree, 6, loud);
		rung[i]++;
	}

	// The figures 1 to 6 on the computer's keyboard pluck the six strings.
	$effect(() =>
		studio.plays(track.id, (figure) => {
			if (figure < 6) pluck(figure);
		})
	);

	let face = $state<HTMLElement>();
	let last: number | null = null;
	/** The string plucked as the finger came down, which is not plucked again as the finger first moves off it. */
	let under: number | null = null;

	/** How far across the strings a pointer is, in strings: 0 is the left edge of the first. */
	const across = (event: PointerEvent) => {
		const box = face!.getBoundingClientRect();
		return ((event.clientX - box.left) / box.width) * strings.length;
	};

	function down(event: PointerEvent) {
		if (event.button !== 0) return;
		event.preventDefault();
		face?.setPointerCapture(event.pointerId);
		last = across(event);
		const i = Math.floor(last);
		under = i >= 0 && i < strings.length ? i : null;
		if (under !== null) pluck(under);
	}

	function move(event: PointerEvent) {
		if (last === null) return;
		const now = across(event);
		// Each string stands in the middle of its sixth: whichever lie between the last place and this are crossed.
		const [from, to] = now > last ? [last, now] : [now, last];
		const crossed: number[] = [];
		for (let i = 0; i < strings.length; i++) if (i + 0.5 > from && i + 0.5 <= to) crossed.push(i);
		if (now < last) crossed.reverse();
		const fresh = crossed.filter((i) => i !== under);
		if (crossed.length) under = null;
		fresh.forEach((i, n) => pluck(i, 0.78 - n * 0.04));
		last = now;
	}

	const SOUNDS = [
		{ id: 'harp', name: 'Harp' },
		{ id: 'zither', name: 'Zither' }
	] as const;
	const sound = $derived(track.patch?.wave === 'sawtooth' ? 'zither' : 'harp');
	const percent = (value: number) => `${Math.round(value * 100)} in 100`;
</script>

<Section name="Strings">
	{#snippet tools()}
		<Switch
			options={chords}
			value={String(root)}
			pick={(id) => (chord = Number(id))}
			label="Chord"
		/>
	{/snippet}
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div
		class="face cr-well"
		bind:this={face}
		onpointerdown={down}
		onpointermove={move}
		onpointerup={() => (last = null)}
		onpointercancel={() => (last = null)}
	>
		{#each strings as string, i (i)}
			<button
				class="string"
				type="button"
				aria-label="String {i + 1}, {string.name}"
				onclick={(event) => event.detail === 0 && pluck(i)}
			>
				{#key rung[i]}
					<i class="wire" data-rung={rung[i] > 0 || undefined} style:--thick="{3.4 - i * 0.4}px"
					></i>
				{/key}
				<span class="mono note">{string.name}</span>
			</button>
		{/each}
	</div>
</Section>

<Section name="Place notes" bind:open={placing}>
	{#snippet tools()}
		<Pager {pages} />
	{/snippet}
	<Notes {track} {pages} low={0} rows={size + 5} />
</Section>

<Section name="Sound">
	<div class="cr-row">
		<Switch
			options={SOUNDS}
			value={sound}
			pick={(id) => studio.shape(track.id, { ...PATCHES[id].patch })}
			label="Which strings"
		/>
		<Knob
			label="Ring"
			value={track.patch?.release ?? 0.6}
			min={0}
			max={1}
			step={0.01}
			text={percent}
			rest={PATCHES[sound].patch.release}
			onstart={() => studio.mark()}
			oninput={(release) => studio.shape(track.id, { release }, false)}
		/>
		<Knob
			label="Open"
			value={track.patch?.cutoff ?? 0.6}
			min={0}
			max={1}
			step={0.01}
			text={percent}
			rest={PATCHES[sound].patch.cutoff}
			onstart={() => studio.mark()}
			oninput={(cutoff) => studio.shape(track.id, { cutoff }, false)}
		/>
	</div>
</Section>

<style>
	.face {
		display: grid;
		grid-template-columns: repeat(6, minmax(0, 1fr));
		height: 168px;
		/* A sweep across the strings plays them, and does not move the page. */
		touch-action: none;
		user-select: none;
	}

	.string {
		position: relative;
		display: grid;
		align-content: end;
		justify-items: center;
		min-width: 0;
		padding: 0 0 8px;
		font: inherit;
		color: var(--text-tertiary);
		cursor: pointer;
		background: none;
		border: 0;
		-webkit-tap-highlight-color: transparent;
	}

	.wire {
		position: absolute;
		top: 8px;
		bottom: 30px;
		left: calc(50% - var(--thick) / 2);
		width: var(--thick);
		background: var(--ink);
		border-radius: 2px;
	}

	.wire[data-rung] {
		animation: ring 420ms var(--ease-soft);
	}

	/* A string shakes from side to side and settles. */
	@keyframes ring {
		0% {
			translate: 3px 0;
			scale: 1.6 1;
		}

		25% {
			translate: -2.5px 0;
		}

		50% {
			translate: 1.5px 0;
			scale: 1.2 1;
		}

		75% {
			translate: -0.8px 0;
		}

		100% {
			translate: 0 0;
			scale: 1 1;
		}
	}

	.note {
		font-size: calc(0.72rem * var(--mono-scale));
	}

	@media (prefers-reduced-motion: reduce) {
		/* It does not shake: it is lit for a moment, and that is all. */
		.wire[data-rung] {
			animation: lit 420ms step-end;
		}

		@keyframes lit {
			from {
				background: var(--text-primary);
			}
		}
	}
</style>
