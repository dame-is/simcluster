<script lang="ts">
	import { EASE, play, TRAVEL } from '#lib/ui/motion.ts';
	import Roll from '#lib/ui/Roll.svelte';
	import type { Direction, Tally } from './community.ts';

	/**
	 * Voting on a post or comment: up, the score, down. The arrows are
	 * outlines, and the way you voted is the one filled in. Pressing it again
	 * takes the vote back. The vote shows the moment it is pressed, and goes
	 * back to what was saved if it doesn't save.
	 *
	 * It stands one of three ways: one over the other beside a post, in a row
	 * under a comment, and in a row with paper of its own on a tile of the
	 * room's floor (./Floor.svelte).
	 */
	let {
		tally,
		what,
		vote,
		disabled = false,
		row = false,
		boxed = false
	}: {
		tally: Tally;
		/** What is voted on, for a screen reader: "this post", "Sam’s comment". */
		what: string;
		/** Save the vote (null takes it back); false if it didn't save. */
		vote: (direction: Direction | null) => Promise<boolean>;
		disabled?: boolean;
		/** Side by side, for a comment; one over the other, for a post. */
		row?: boolean;
		/** With `row`, for a tile on the floor: on paper of its own, so the arrows read on any tint. */
		boxed?: boolean;
	} = $props();

	/** The vote pressed and not saved yet; undefined when there is none on its way. */
	let want = $state<Direction | null | undefined>(undefined);

	const worth = (d: Direction | null) => (d === 'up' ? 1 : d === 'down' ? -1 : 0);
	const mine = $derived(want === undefined ? tally.mine : want);
	const score = $derived(tally.score - worth(tally.mine) + worth(mine));
	/** Whether the score is written with more than three characters ("1,284"), and so is set smaller. */
	const long = $derived(score.toLocaleString().length > 3);

	async function press(button: HTMLButtonElement, direction: Direction) {
		if (want !== undefined || disabled) return;
		want = mine === direction ? null : direction;
		if (want) {
			const hop = direction === 'up' ? '0 -4px' : '0 4px';
			play(
				button.querySelector('svg'),
				[{ translate: '0 0' }, { translate: hop }, { translate: '0 0' }],
				{
					duration: TRAVEL,
					easing: EASE.soft
				}
			);
		}
		try {
			await vote(want);
		} finally {
			want = undefined;
		}
	}
</script>

<div class="votes" data-row={row || undefined} data-boxed={(row && boxed) || undefined}>
	<button
		type="button"
		aria-pressed={mine === 'up'}
		disabled={disabled || want !== undefined}
		title={mine === 'up' ? 'Take your vote back' : 'Vote up'}
		onclick={(event) => press(event.currentTarget, 'up')}
	>
		<svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">
			<path d="M10 2.8 17 10h-3.8v7H6.8v-7H3z" />
		</svg>
		<span class="sr-only">Vote {what} up</span>
	</button>
	<span
		class="score display"
		data-long={long || undefined}
		title="{tally.up} up, {tally.down} down"
	>
		<Roll value={score} /><span class="sr-only"> points</span>
	</span>
	<button
		type="button"
		aria-pressed={mine === 'down'}
		disabled={disabled || want !== undefined}
		title={mine === 'down' ? 'Take your vote back' : 'Vote down'}
		onclick={(event) => press(event.currentTarget, 'down')}
	>
		<svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">
			<path d="M10 17.2 3 10h3.8V3h6.4v7H17z" />
		</svg>
		<span class="sr-only">Vote {what} down</span>
	</button>
</div>

<style>
	/* As wide as four figures, and only as tall as what is in it, however tall the post beside it. */
	.votes {
		display: inline-grid;
		align-self: start;
		justify-items: center;
		gap: 4px;
		width: 48px;
	}

	/* For a comment: one row, as tall as the small buttons beside it, its arrow in line with the words above. */
	.votes[data-row] {
		display: inline-flex;
		align-items: center;
		gap: 2px;
		width: auto;
		margin-left: -7px;
	}

	button {
		display: inline-grid;
		place-items: center;
		width: 40px;
		height: 30px;
		padding: 0;
		color: var(--text-tertiary);
		cursor: pointer;
		background: none;
		border: 0;
		border-radius: var(--radius-control);
		transition:
			color var(--motion-quick) var(--ease-soft),
			background var(--motion-quick) var(--ease-soft);
	}

	.votes[data-row] button {
		width: 32px;
		height: 32px;
	}

	button:disabled {
		cursor: default;
	}

	path {
		fill: transparent;
		stroke: currentColor;
		stroke-width: 1.6;
		stroke-linejoin: round;
		transition: fill var(--motion-quick) var(--ease-soft);
	}

	@media (hover: hover) {
		button:not(:disabled):hover {
			color: var(--room);
			background: var(--bg-secondary);
		}
	}

	button[aria-pressed='true'] {
		color: var(--room);
	}

	button[aria-pressed='true'] path {
		fill: currentColor;
	}

	/* Figures sit high on their line, so a little is put over them to stand them halfway between the arrows. */
	.score {
		padding-top: 2px;
		font-size: 1.3rem;
		line-height: 1;
		color: var(--text-primary);
		text-align: center;
	}

	.score[data-long] {
		font-size: 0.98rem;
		line-height: calc(1.3 / 0.98);
	}

	.votes[data-row] .score {
		min-width: 1.6ch;
		padding-top: 0;
		font-size: 1rem;
	}

	/*
	 * For a tile on the floor: the row in a box, on the paper a card is on and
	 * with a tile's edge, so the arrows and the ink of a vote read the same on
	 * the palest tile and the deepest. It is no taller than the discs beside it
	 * need, and a long score is set smaller to keep it narrow.
	 */
	.votes[data-row][data-boxed] {
		gap: 0;
		margin-left: 0;
		background: var(--bg-elevated);
		border: 1.5px solid color-mix(in srgb, var(--room) var(--tile-edge-mix), var(--tile-edge-base));
		border-radius: var(--radius-control);
	}

	.votes[data-row][data-boxed] button {
		position: relative;
		width: 32px;
		height: 26px;
		border-radius: 0;
	}

	/* The ring round an arrow the keys are on is drawn inside the box, clear of the score. */
	.votes[data-row][data-boxed] button:focus-visible {
		outline-offset: -2px;
	}

	.votes[data-row][data-boxed] .score[data-long] {
		font-size: 0.86rem;
		line-height: 1;
	}

	/* A finger needs more to press than a pointer does. */
	@media (max-width: 760px) {
		button {
			width: 48px;
			height: 36px;
		}

		.votes {
			gap: 2px;
		}

		.votes[data-row] {
			margin-left: -9px;
		}

		.votes[data-row] button {
			width: 36px;
			height: 36px;
		}

		.votes[data-row][data-boxed] button {
			width: 36px;
			height: 28px;
		}

		/* The box is kept short for the tile's sake, so each arrow takes a press from a little above and below it. */
		.votes[data-row][data-boxed] button::after {
			content: '';
			position: absolute;
			inset: -8px 0;
		}
	}
</style>
