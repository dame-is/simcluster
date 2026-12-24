<!--
  One tape on the group's shelf in Create's Music, drawn as a cassette: a
  label with its name, a window with what each of its modules plays (each
  strip in the ink that module wears), and a line on how long and how fast
  it is. The whole of it is a key: pressing it opens the tape on the board.

  The one that is on the board is marked, and while the board plays, its
  reels turn and a line crosses its window where the tape is (--through,
  which ./Studio.svelte writes on the board). For someone who asks for less
  motion the reels stand still.

  ./GroupShelf.svelte lays these out, and says under each who put it up.
-->
<script lang="ts">
	import type { ShelfTape } from '#lib/data/types.ts';
	import Lane from './Lane.svelte';
	import { clockText, loopSeconds, NOTE_NAMES, SCALES } from './tape.ts';

	let {
		entry,
		here = false,
		onopen
	}: { entry: ShelfTape; here?: boolean; onopen: () => void } = $props();

	const tape = $derived(entry.tape);
	const facts = $derived(
		[
			clockText(loopSeconds(tape)),
			`${tape.bpm} bpm`,
			`${NOTE_NAMES[tape.key]} ${SCALES[tape.scale].name.toLowerCase()}`
		].join(' · ')
	);
</script>

<button
	class="cassette"
	type="button"
	data-here={here || undefined}
	aria-label="{tape.name}, by {entry.by.name}: open it on the board"
	aria-current={here ? 'true' : undefined}
	onclick={onopen}
>
	<span class="label"><strong>{tape.name}</strong></span>
	<span class="window" aria-hidden="true">
		<i class="hub"></i>
		<span class="lanes" style:--bars={tape.bars}>
			{#each tape.tracks as track (track.id)}
				<span class="strip" style:--ink="var(--data-{track.ink})"><Lane {track} {tape} /></span>
			{/each}
		</span>
		<i class="hub"></i>
	</span>
	<span class="mono facts">{here ? 'On the board' : facts}</span>
</button>

<style>
	.cassette {
		display: grid;
		gap: 7px;
		width: 100%;
		min-width: 0;
		margin: 0 0 var(--lift);
		padding: 8px;
		font: inherit;
		color: var(--text-primary);
		text-align: left;
		cursor: pointer;
		user-select: none;
		background: var(--cap);
		border: var(--edge) solid var(--cap-edge);
		border-radius: var(--radius-card);
		box-shadow: 0 var(--lift) 0 var(--cap-edge);
		transition:
			translate var(--motion-press) var(--ease-soft),
			box-shadow var(--motion-press) var(--ease-soft),
			background var(--motion-quick) var(--ease-soft),
			border-color var(--motion-quick) var(--ease-soft);
		-webkit-tap-highlight-color: transparent;
	}

	@media (hover: hover) {
		.cassette:hover {
			background: color-mix(in srgb, var(--ink) 9%, var(--cap));
		}
	}

	.cassette:active {
		box-shadow: 0 0 0 var(--cap-edge);
		translate: 0 var(--lift);
	}

	/* The one on the board stays most of the way down, with the board's ink round it. */
	.cassette[data-here] {
		border-color: var(--ink);
		box-shadow: 0 1px 0 var(--ink);
		translate: 0 calc(var(--lift) - 1px);
	}

	.label {
		display: block;
		min-width: 0;
		padding: 5px 8px;
		background: color-mix(in srgb, var(--ink) 18%, var(--bg-elevated));
		border: var(--edge) solid color-mix(in srgb, var(--ink) 45%, var(--border-medium));
		border-radius: var(--radius-control);
	}

	.label strong {
		display: block;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	/* The window: a reel either side, and the tape's strips between them. */
	.window {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		gap: 8px;
		align-items: center;
		padding: 6px 8px;
		background: var(--well);
		border: var(--edge) solid var(--well-edge);
		border-radius: var(--radius-control);
	}

	.hub {
		display: block;
		width: 20px;
		height: 20px;
		background:
			radial-gradient(circle, var(--well) 0 3px, transparent 3.5px),
			conic-gradient(
				var(--cap-edge) 0 8%,
				transparent 8% 33%,
				var(--cap-edge) 33% 41%,
				transparent 41% 66%,
				var(--cap-edge) 66% 74%,
				transparent 74%
			),
			var(--cap);
		border: var(--edge) solid var(--cap-edge);
		border-radius: 50%;
	}

	:global(.cr-board[data-playing]) .cassette[data-here] .hub {
		animation: wind 2.4s linear infinite;
	}

	@keyframes wind {
		to {
			rotate: 1turn;
		}
	}

	.lanes {
		display: grid;
		grid-auto-rows: minmax(0, 1fr);
		gap: 1px;
		height: 48px;
		min-width: 0;
	}

	.strip {
		display: block;
		min-width: 0;
		min-height: 0;
	}

	/* A module's strip, made as thin as the window needs: no frame of its own, and no bar lines. */
	.strip :global(.lane) {
		height: 100%;
		background: none;
		border: 0;
		border-radius: 0;
	}

	.strip :global(.lane svg) {
		inset: 0;
		height: 100%;
	}

	/* Only the tape that is on the board has a place the sound is at. */
	.cassette:not([data-here]) .strip :global(.head) {
		display: none;
	}

	.facts {
		overflow: hidden;
		font-size: calc(0.74rem * var(--mono-scale));
		color: var(--text-tertiary);
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.cassette[data-here] .facts {
		color: var(--text-primary);
	}

	@media (prefers-reduced-motion: reduce) {
		.cassette {
			transition: none;
		}

		:global(.cr-board[data-playing]) .cassette[data-here] .hub {
			animation: none;
		}
	}
</style>
