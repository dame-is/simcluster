<!--
  A row of keys on the music board in the Create room, for a synth. Every key is a
  note of the tape's scale, so nothing played on them is out of tune with
  the rest, and the scale's first note is marked wherever it comes round.

  A key sounds for as long as it is held, a finger can slide from key to
  key, and several can be held at once. While the tape records, what is
  played is written with the length it was held for. With the keyboard, a
  key that has the focus is played with Enter or Space.
-->
<script lang="ts">
	import Glyph from './Glyph.svelte';
	import { studio } from './studio.svelte.ts';
	import { baseOf, isRoot, nameOf, SCALES, type Track } from './tape.ts';

	let { track, low = $bindable(0) }: { track: Track; low?: number } = $props();

	const tape = $derived(studio.tape);
	const size = $derived(SCALES[tape.scale].steps.length);

	let width = $state(0);
	/** As many keys as fit at a width a finger can press, and at least an octave. */
	const count = $derived(Math.min(size * 2 + 1, Math.max(size + 1, Math.floor((width - 16) / 44))));
	const keys = $derived(
		Array.from({ length: count }, (_, i) => {
			const degree = low + i;
			return { degree, name: nameOf(tape, degree, baseOf(track)), root: isRoot(tape, degree) };
		})
	);

	/** The keys that are down, and the way to let each go, by the pointer holding it. */
	const held = new Map<number, { degree: number; release: () => void }>();
	let down = $state<number[]>([]);
	let bed = $state<HTMLElement>();

	function under(event: PointerEvent): number | null {
		const key = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-degree]');
		return key instanceof HTMLElement && bed?.contains(key) ? Number(key.dataset.degree) : null;
	}

	function start(pointer: number, degree: number | null) {
		if (degree === null) return;
		held.set(pointer, { degree, release: studio.press(track.id, degree) });
		down = [...held.values()].map((key) => key.degree);
	}

	function stop(pointer: number) {
		held.get(pointer)?.release();
		held.delete(pointer);
		down = [...held.values()].map((key) => key.degree);
	}

	function press(event: PointerEvent) {
		if (event.button !== 0) return;
		event.preventDefault();
		bed?.setPointerCapture(event.pointerId);
		start(event.pointerId, under(event));
	}

	function slide(event: PointerEvent) {
		const now = held.get(event.pointerId);
		if (!now && !bed?.hasPointerCapture(event.pointerId)) return;
		const degree = under(event);
		if (degree === now?.degree) return;
		stop(event.pointerId);
		start(event.pointerId, degree);
	}

	// The figures on the computer's keyboard hold the first ten keys in view, each as a finger of its own.
	$effect(() =>
		studio.plays(track.id, (figure) => {
			if (figure >= count) return;
			const finger = -1 - figure;
			stop(finger);
			start(finger, low + figure);
			return () => stop(finger);
		})
	);

	// Whatever is still held when the keys go away is let go.
	$effect(() => () => {
		for (const pointer of [...held.keys()]) stop(pointer);
	});
</script>

<div class="keys">
	<div class="shift" role="group" aria-label="Which keys">
		<button
			class="cr-cap lower"
			data-size="icon"
			type="button"
			aria-label="Lower keys"
			disabled={low <= -size * 2}
			onclick={() => (low -= size)}
		>
			<Glyph name="chevron" size={14} />
		</button>
		<button
			class="cr-cap"
			data-size="icon"
			type="button"
			aria-label="Higher keys"
			disabled={low >= size * 2}
			onclick={() => (low += size)}
		>
			<Glyph name="chevron" size={14} />
		</button>
	</div>
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div
		class="bed cr-well"
		bind:this={bed}
		bind:clientWidth={width}
		style:--keys={count}
		onpointerdown={press}
		onpointermove={slide}
		onpointerup={(event) => stop(event.pointerId)}
		onpointercancel={(event) => stop(event.pointerId)}
	>
		{#each keys as key, i (key.degree)}
			<button
				class="key"
				type="button"
				data-degree={key.degree}
				data-root={key.root || undefined}
				data-down={down.includes(key.degree) || undefined}
				aria-label={key.name}
				onclick={(event) => event.detail === 0 && studio.hit(track.id, key.degree, 2, 0.8)}
			>
				{#if i < 10}<kbd class="mono figure">{(i + 1) % 10}</kbd>{/if}
				<span class="mono note">{key.name}</span>
			</button>
		{/each}
	</div>
</div>

<style>
	.keys {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: 8px;
		align-items: stretch;
	}

	.shift {
		display: grid;
		gap: 6px;
		align-content: center;
	}

	.lower :global(svg) {
		rotate: 180deg;
	}

	.bed {
		display: grid;
		grid-template-columns: repeat(var(--keys), minmax(0, 1fr));
		gap: 4px;
		padding: 8px 8px 12px;
		/* A finger sliding along the keys plays them, and does not move the page. */
		touch-action: none;
		user-select: none;
	}

	.key {
		display: grid;
		align-content: space-between;
		justify-items: center;
		min-width: 0;
		height: 104px;
		padding: 6px 0 8px;
		font: inherit;
		color: var(--text-secondary);
		cursor: pointer;
		background: var(--cap);
		border: var(--edge) solid var(--cap-edge);
		border-radius: var(--radius-control);
		box-shadow: 0 4px 0 var(--cap-edge);
		transition:
			translate var(--motion-press) var(--ease-soft),
			box-shadow var(--motion-press) var(--ease-soft),
			background var(--motion-press) var(--ease-soft);
		-webkit-tap-highlight-color: transparent;
	}

	.key[data-root] {
		color: var(--text-primary);
		background: color-mix(in srgb, var(--ink) 16%, var(--cap));
	}

	.key[data-down] {
		color: var(--on-ink);
		background: var(--ink);
		box-shadow: 0 0 0 var(--cap-edge);
		translate: 0 4px;
	}

	.note {
		grid-row: 2;
		font-size: calc(0.74rem * var(--mono-scale));
	}

	/* The figure on the computer's keyboard that plays it, where there is one. */
	.figure {
		display: none;
		font-size: calc(0.68rem * var(--mono-scale));
		color: var(--text-faint);
	}

	.key[data-down] .figure {
		color: inherit;
	}

	@media (hover: hover) and (pointer: fine) {
		.figure {
			display: block;
		}
	}

	@media (max-width: 760px) {
		.keys {
			grid-template-columns: minmax(0, 1fr);
		}

		.shift {
			grid-auto-flow: column;
			justify-content: start;
		}

		.key {
			height: 120px;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.key {
			transition: none;
		}
	}
</style>
