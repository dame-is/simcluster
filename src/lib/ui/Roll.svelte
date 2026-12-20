<script lang="ts">
	import { untrack } from 'svelte';
	import { EASE, PANEL, play, roll } from './motion.ts';

	/**
	 * Words or a figure that roll over to the next when they change, in place
	 * of changing in one frame: a count of votes or replies, the name of where
	 * you are, what a button says.
	 *
	 * A number rolls figure by figure, so only the figures that change move,
	 * and it rolls upward when it grows and downward when it shrinks. Words
	 * roll as one piece, the way `way` says (1 is upward), and the space they
	 * take follows the new words across.
	 *
	 * It is the size of what it shows and sits on the line like any other
	 * word. Nothing rolls when the page first shows it.
	 */
	let { value, way = 1 }: { value: string | number; way?: 1 | -1 } = $props();

	const figure = $derived(typeof value === 'number');
	const text = $derived(typeof value === 'number' ? value.toLocaleString() : value);
	/** A number's characters, each with its place counted from the right, so 9 to 10 moves one figure and adds one. */
	const places = $derived(
		figure ? [...text].map((char, i, all) => ({ char, place: all.length - 1 - i })) : []
	);

	let box = $state<HTMLElement>();
	/** What it showed last, how wide that was, and which way this change is heading. */
	let was = untrack(() => value);
	let width = 0;
	let heading: number = untrack(() => way);
	const towards = () => heading;
	/** The words' space on its way to a new width, while it is. */
	let sizing: Animation | undefined;

	// Before the page changes: which way to roll, and how wide the words were.
	$effect.pre(() => {
		const now = value;
		heading = typeof now === 'number' && typeof was === 'number' ? (now < was ? -1 : 1) : way;
		was = now;
		width = untrack(() => box)?.getBoundingClientRect().width ?? 0;
	});

	// After it has: the space the words take goes across to its new width with them. While it
	// does, the words are cut at its edge and not shortened to fit it (see `data-sizing` below).
	$effect(() => {
		void text;
		const node = box;
		if (figure || !node || !width) return;
		// One still under way is stopped first, so that what is measured is where the words will rest.
		sizing?.cancel();
		const to = node.getBoundingClientRect().width;
		if (Math.abs(to - width) < 1) return;
		const mine = play(node, [{ width: `${width}px` }, { width: `${to}px` }], {
			duration: PANEL,
			easing: EASE.move
		});
		sizing = mine;
		if (!mine) return;
		node.dataset.sizing = '';
		const over = () => {
			if (sizing !== mine) return;
			sizing = undefined;
			delete node.dataset.sizing;
		};
		mine.finished.then(over, over);
	});
</script>

{#if figure}
	<span class="roll">
		<span class="sr-only">{text}</span>
		<span aria-hidden="true">
			{#each places as { char, place } (place)}
				<span class="cell">
					{#key char}
						<span in:roll={{ way: towards, delay: place * 25 }} out:roll={{ way: towards }}>
							{char}
						</span>
					{/key}
				</span>
			{/each}
		</span>
	</span>
{:else}
	<span class="roll words" bind:this={box}>
		{#key text}
			<span in:roll={{ way: towards }} out:roll={{ way: towards }}>{text}</span>
		{/key}
	</span>
{/if}

<style>
	.roll {
		position: relative;
		white-space: nowrap;
		font-variant-numeric: tabular-nums;
	}

	.cell,
	.cell > span,
	.words,
	.words > span {
		display: inline-block;
	}

	.cell {
		position: relative;
	}

	/* Words too long for where they are end in an ellipsis, as they would unrolled. */
	.words,
	.words > span {
		max-width: 100%;
		vertical-align: bottom;
	}

	.words > span {
		overflow-x: clip;
		text-overflow: ellipsis;
	}

	/*
	 * While the space is changing width, an ellipsis would come and go in the middle of the
	 * roll. The words keep their own width, and the space cuts them off at its edge.
	 */
	.words:global([data-sizing]) {
		overflow-x: clip;
	}

	.words:global([data-sizing]) > :global(span) {
		max-width: none;
		text-overflow: clip;
	}

	/* What is on its way out gives up its place, so that what comes in is where it will stay. */
	.cell > :global(span[inert]),
	.words > :global(span[inert]) {
		position: absolute;
		top: 0;
		left: 0;
	}
</style>
