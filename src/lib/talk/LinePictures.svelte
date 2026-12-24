<script lang="ts">
	import type { PictureSource } from '#lib/atproto/pictures.svelte.ts';
	import type { Message } from '#lib/data/types.ts';
	import { labelChoices } from '#lib/labels/choices.svelte.ts';
	import Cover from '#lib/labels/Cover.svelte';
	import { coverFor } from '#lib/labels/labels.ts';
	import Picture from '#lib/photos/Picture.svelte';
	import { pileFor } from '#lib/photos/stack.ts';
	import { printShape, printWidth, ROOMY, SNUG } from './pictures.ts';

	/**
	 * The pictures that went with a line of chat, under its words
	 * (./Channel.svelte). One picture is a print: the picture whole, on a
	 * border of paper, turned a little. Several are a pile of prints with the
	 * first on top, drawn as the Photos room draws an album in its list
	 * (src/lib/photos/stack.ts, and the page's own rules for `.pile` and
	 * `.print`). A press opens them larger (`onopen`).
	 *
	 * Pictures whose writer put a content warning on them are covered as the
	 * member has chosen on Bluesky (src/lib/labels), and aren't fetched until
	 * they choose to see them.
	 */
	let {
		message,
		space,
		compact = false,
		onopen
	}: {
		message: Message;
		/** Where the pictures are kept: the rooms (src/lib/atproto/rooms.svelte.ts). */
		space: PictureSource;
		/** Drawn small, in the chat over a room. */
		compact?: boolean;
		/** Look at them larger, starting from the first. */
		onopen: () => void;
	} = $props();

	const pictures = $derived(message.pictures ?? []);
	const first = $derived(pictures[0]);
	const n = $derived(pictures.length);

	/** Whether the member has chosen to see pictures that carry a warning. */
	let shown = $state(false);
	const warned = $derived(coverFor(message.warnings ?? [], labelChoices.viewer, message.by.id));
	const cover = $derived(warned && (warned.shut || !shown) ? warned : null);

	const prints = $derived(
		pileFor(
			message.id,
			pictures.map((picture) => picture.width / picture.height)
		)
	);
	const shape = $derived(first ? printShape(first.width, first.height) : 1);
</script>

{#if first}
	<div class="line-pictures" data-compact={compact || undefined}>
		{#if cover}
			<div class="warned">
				<Cover
					{cover}
					note="Whoever sent {n > 1 ? 'these' : 'this'} put a content warning on {n > 1
						? 'them'
						: 'it'}."
					offer
					lift={() => (shown = true)}
				/>
			</div>
		{:else if n === 1}
			<button
				class="solo"
				type="button"
				style:--w="{printWidth(shape, compact ? SNUG : ROOMY)}px"
				onclick={onopen}
			>
				<span class="print" data-depth="0" style:--shape={shape} style:--tilt="{prints[0].tilt}deg">
					<Picture {space} photo={first} />
				</span>
				<span class="sr-only">
					{first.alt ? '' : 'A picture with no description'}. Look at it larger
				</span>
			</button>
		{:else}
			<button class="pile" type="button" onclick={onopen}>
				{#each prints as print (print.depth)}
					{const picture = $derived(pictures[print.photo ?? 0])}
					<span
						class="print"
						data-depth={print.depth}
						style:width="{print.width * 100}%"
						style:--shape={print.shape}
						style:--tilt="{print.tilt}deg"
						style:--x="{print.shift[0] * 100}%"
						style:--y="{print.shift[1] * 100}%"
						style:z-index={3 - print.depth}
					>
						<Picture {space} photo={picture} />
					</span>
				{/each}
				<span class="count mono" aria-hidden="true">{n}</span>
				<span class="sr-only">{n} pictures. Look at them larger</span>
			</button>
		{/if}
	</div>
{/if}

<style>
	.line-pictures {
		--paper: 5px;
		display: flex;
		margin: 6px 0 4px;
	}

	.line-pictures[data-compact] {
		--paper: 4px;
	}

	.warned {
		width: min(100%, 22em);
	}

	.solo,
	.pile {
		position: relative;
		display: grid;
		place-items: center;
		min-width: 0;
		margin: 0;
		font: inherit;
		color: inherit;
		cursor: zoom-in;
		background: none;
		border: 0;
		border-radius: var(--radius-card);
	}

	/*
	 * A lone print is as wide as its shape lets it be in the room it has. Its
	 * paper sits in the button's padding, round the picture: content-box, so
	 * the border doesn't crop it.
	 */
	.solo {
		width: min(100%, calc(var(--w) + var(--paper) * 2));
		padding: calc(var(--paper) + 2px) var(--paper);
	}

	.solo .print {
		width: 100%;
	}

	/* A pile: a box of one shape, with the prints in its middle (PILE in src/lib/photos/stack.ts). */
	.pile {
		width: min(100%, 240px);
		aspect-ratio: 5 / 4;
		padding: 14px;
	}

	.line-pictures[data-compact] .pile {
		width: min(100%, 190px);
		padding: 11px;
	}

	.print {
		grid-area: 1 / 1;
		position: relative;
		display: block;
		box-sizing: content-box;
		aspect-ratio: var(--shape);
		overflow: hidden;
		background: var(--bg-secondary);
		border: var(--paper) solid var(--bg-elevated);
		border-radius: 2px;
		box-shadow:
			0 0 0 var(--edge) var(--border-subtle),
			var(--shadow-tool);
		rotate: var(--tilt, 0deg);
		translate: var(--x, 0) var(--y, 0);
		transition:
			rotate var(--motion-panel) var(--ease-soft),
			translate var(--motion-panel) var(--ease-soft),
			box-shadow var(--motion-quick) var(--ease-soft);
	}

	.print :global(.picture) {
		position: absolute;
		inset: 0;
	}

	/* How many are in the pile, on its corner. */
	.count {
		position: absolute;
		right: 6px;
		bottom: 6px;
		z-index: 4;
		min-width: 1.9em;
		padding: 1px 6px;
		font-size: calc(0.74rem * var(--mono-scale));
		font-weight: 600;
		line-height: 1.5;
		color: var(--text-secondary);
		text-align: center;
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-medium);
		border-radius: var(--radius-control);
	}

	:is(.solo, .pile):focus-visible {
		outline: 2px solid var(--text-accent);
		outline-offset: 2px;
	}

	/* Picked up: the top print lifts. The prints under it fan out, unless less motion is asked for. */
	:is(.solo, .pile):is(:hover, :focus-visible) .print[data-depth='0'] {
		box-shadow:
			0 0 0 var(--edge) var(--border-subtle),
			var(--shadow-pop);
	}

	@media (prefers-reduced-motion: no-preference) {
		:is(.solo, .pile):is(:hover, :focus-visible) .print[data-depth='0'] {
			translate: 0 -3px;
		}

		.pile:is(:hover, :focus-visible) .print:not([data-depth='0']) {
			rotate: calc(var(--tilt) * 1.6);
			translate: calc(var(--x) * 1.7) calc(var(--y) * 1.7);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.print {
			transition: none;
		}
	}
</style>
