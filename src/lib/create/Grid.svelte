<!--
  A grid of steps on the music board in the Create room: a row a sound (the drum
  machine) or a row a note (a synth's or the strings' notes), and a square a
  step. A square pressed puts a note there or takes it off, and dragging
  across a row with a mouse does the same to each square it crosses. The
  column that is sounding is lit as the tape goes by.

  It shows a bar at a time, or half a bar where there is no room for
  sixteen squares a finger can press (./pager.svelte.ts).
-->
<script lang="ts">
	import type { Pages } from './pager.svelte.ts';
	import { studio } from './studio.svelte.ts';
	import { type Track } from './tape.ts';

	export type Row = {
		pitch: number;
		name: string;
		/** Whether it is the scale's first note, and so marked. */
		root?: boolean;
	};

	let {
		track,
		rows,
		pages,
		length = 1,
		label,
		tap
	}: {
		track: Track;
		rows: readonly Row[];
		pages: Pages;
		/** How long a note put on a square lasts, in steps. */
		length?: number;
		/** What the grid is, for anything that reads the page aloud. */
		label: string;
		/** What pressing a row's name does: the drum machine plays that sound. */
		tap?: (pitch: number) => void;
	} = $props();

	let width = $state(0);

	// Sixteen squares need about 30px each to be pressed by a finger: under that, half a bar at a time.
	$effect(() => {
		pages.per = width && width < 560 ? 8 : 16;
	});

	$effect(() => {
		if (!studio.playing) pages.rest();
	});

	const steps = $derived(Array.from({ length: pages.per }, (_, i) => pages.from + i));

	/** What is on each square in view: a note starting there, or one still sounding from before. */
	const cells = $derived.by(() => {
		const on = new Set<string>();
		const tail = new Set<string>();
		for (const [at, pitch, long] of track.notes) {
			const start = Math.floor(at);
			on.add(`${pitch}:${start}`);
			for (let step = start + 1; step < at + long - 0.01; step++) tail.add(`${pitch}:${step}`);
		}
		return { on, tail };
	});

	/** While a mouse is held down on the grid: whether it is putting notes on or taking them off. */
	let painting: boolean | null = null;
	/** Whether the square under the mouse was already changed as the button went down. */
	let done = false;

	function press(event: PointerEvent, pitch: number, step: number) {
		if (event.pointerType !== 'mouse' || event.button !== 0) return;
		event.preventDefault();
		painting = !cells.on.has(`${pitch}:${step}`);
		done = true;
		studio.toggle(track.id, step, pitch, length);
	}

	function cross(event: PointerEvent, pitch: number, step: number) {
		if (painting === null || event.buttons !== 1) return;
		if (cells.on.has(`${pitch}:${step}`) !== painting) studio.toggle(track.id, step, pitch, length);
	}

	/** A finger or the keyboard: a mouse has already done its work on the way down. */
	function click(pitch: number, step: number) {
		if (done) {
			done = false;
			return;
		}
		studio.toggle(track.id, step, pitch, length);
	}
</script>

<!--
  The button comes up before the click it makes, so the click still finds
  `done` set. A drag that ends off the grid makes no click, and the next
  press starts afresh.
-->
<svelte:window onpointerup={() => (painting = null)} onpointerdowncapture={() => (done = false)} />

<div class="grid" role="group" aria-label={label} bind:clientWidth={width} style:--per={pages.per}>
	{#each rows as row (row.pitch)}
		<div class="row">
			{#if tap}
				<button class="cr-cap name" type="button" onclick={() => tap(row.pitch)}>{row.name}</button>
			{:else}
				<span class="name mono" data-root={row.root || undefined}>{row.name}</span>
			{/if}
			{#each steps as step (step)}
				{const key = $derived(`${row.pitch}:${step}`)}
				<button
					class="cell"
					type="button"
					aria-pressed={cells.on.has(key)}
					aria-label="{row.name}, step {(step % 16) + 1}"
					data-tail={cells.tail.has(key) || undefined}
					data-beat={step % 4 === 0 || undefined}
					data-now={studio.step === step || undefined}
					onpointerdown={(event) => press(event, row.pitch, step)}
					onpointerenter={(event) => cross(event, row.pitch, step)}
					onclick={() => click(row.pitch, step)}
				></button>
			{/each}
		</div>
	{/each}
</div>

<style>
	.grid {
		display: grid;
		gap: 4px;
		min-width: 0;
		padding: 8px;
		background: var(--well);
		border: var(--edge) solid var(--well-edge);
		border-radius: var(--radius-control);
	}

	.row {
		display: grid;
		grid-template-columns: 76px repeat(var(--per), minmax(0, 1fr));
		gap: 3px;
		align-items: center;
	}

	/* A little air between the beats, so four squares read as one beat. */
	.cell[data-beat]:not(:nth-child(2)) {
		margin-left: 4px;
	}

	.name {
		justify-content: flex-start;
		min-width: 0;
		overflow: hidden;
		font-size: 0.8rem;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	span.name {
		padding-right: 6px;
		font-size: calc(0.78rem * var(--mono-scale));
		color: var(--text-tertiary);
		text-align: right;
	}

	span.name[data-root] {
		font-weight: 700;
		color: var(--ink);
	}

	.grid .cr-cap.name {
		--lift: 2px;

		min-height: 30px;
		padding: 0 8px;
	}

	.cell {
		position: relative;
		min-width: 0;
		height: 30px;
		padding: 0;
		cursor: pointer;
		background: var(--cap);
		border: var(--edge) solid color-mix(in srgb, var(--text-primary) 18%, var(--bg-elevated));
		border-radius: 2px;
		transition:
			background var(--motion-press) var(--ease-soft),
			scale var(--motion-press) var(--ease-soft);
		-webkit-tap-highlight-color: transparent;
	}

	.cell[data-beat] {
		background: color-mix(in srgb, var(--ink) 9%, var(--cap));
	}

	.cell[data-tail] {
		background: color-mix(in srgb, var(--ink) 34%, var(--cap));
	}

	.cell[aria-pressed='true'] {
		background: var(--ink);
		border-color: color-mix(in srgb, var(--ink) 70%, var(--text-primary));
	}

	.cell:active {
		scale: 0.9;
	}

	/* The step that is sounding: an edge on every square of the column, and a hit that is on it swells. */
	.cell[data-now] {
		outline: 2px solid var(--text-primary);
		outline-offset: -1px;
	}

	.cell[data-now][aria-pressed='true'] {
		scale: 1.08;
	}

	@media (pointer: coarse) {
		.cell,
		.grid .cr-cap.name {
			height: 40px;
			min-height: 40px;
		}
	}

	@container (max-width: 520px) {
		.row {
			grid-template-columns: 62px repeat(var(--per), minmax(0, 1fr));
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.cell {
			transition: none;
		}

		.cell:active,
		.cell[data-now][aria-pressed='true'] {
			scale: none;
		}
	}
</style>
