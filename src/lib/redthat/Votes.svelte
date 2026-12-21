<script lang="ts">
	import { EASE, play, TRAVEL } from '#lib/ui/motion.ts';
	import Roll from '#lib/ui/Roll.svelte';
	import type { Direction, Tally } from './community.ts';

	/**
	 * Voting on a post or comment: up, the score, down, in one box, so the
	 * score has its own place between the two arrows and isn't taken for a
	 * third button. Pressing the way you already voted takes the vote back.
	 * The vote shows the moment it is pressed, and goes back to what was
	 * saved if it doesn't save. Giving a vote makes its arrow hop, the way
	 * the Lab's upvote does; taking one back is quiet.
	 */
	let {
		tally,
		what,
		vote,
		disabled = false,
		row = false
	}: {
		tally: Tally;
		/** What is voted on, for a screen reader: "this post", "Sam’s comment". */
		what: string;
		/** Save the vote (null takes it back); false if it didn't save. */
		vote: (direction: Direction | null) => Promise<boolean>;
		disabled?: boolean;
		/** Side by side, for a comment; one over the other, for a post. */
		row?: boolean;
	} = $props();

	/** The vote pressed and not saved yet; undefined when there is none on its way. */
	let want = $state<Direction | null | undefined>(undefined);

	const worth = (d: Direction | null) => (d === 'up' ? 1 : d === 'down' ? -1 : 0);
	const mine = $derived(want === undefined ? tally.mine : want);
	const score = $derived(tally.score - worth(tally.mine) + worth(mine));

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

<div class="votes" data-row={row || undefined} data-mine={mine ?? undefined}>
	<button
		class="up"
		type="button"
		aria-pressed={mine === 'up'}
		disabled={disabled || want !== undefined}
		title={mine === 'up' ? 'Take your vote back' : 'Vote up'}
		onclick={(event) => press(event.currentTarget, 'up')}
	>
		<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
			<path d="M8 3.5 13 10H3z" fill="currentColor" />
		</svg>
		<span class="sr-only">Vote {what} up</span>
	</button>
	<span class="score mono" title="{tally.up} up, {tally.down} down">
		<Roll value={score} /><span class="sr-only"> points</span>
	</span>
	<button
		class="down"
		type="button"
		aria-pressed={mine === 'down'}
		disabled={disabled || want !== undefined}
		title={mine === 'down' ? 'Take your vote back' : 'Vote down'}
		onclick={(event) => press(event.currentTarget, 'down')}
	>
		<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
			<path d="M8 12.5 3 6h10z" fill="currentColor" />
		</svg>
		<span class="sr-only">Vote {what} down</span>
	</button>
</div>

<style>
	/* One box, drawn as the Lab's upvote is, with the arrows inside it and the score between them. */
	.votes {
		display: inline-grid;
		justify-items: center;
		align-content: start;
		width: 48px;
		padding: 3px;
		background: var(--bg-secondary);
		border: var(--edge) solid var(--border-medium);
		border-radius: var(--radius-control);
		transition: border-color var(--motion-quick) var(--ease-soft);
	}

	/* For a comment: one row, as tall as the small buttons beside it. */
	.votes[data-row] {
		display: inline-flex;
		align-items: center;
		width: auto;
		height: 32px;
		padding: 0 2px;
	}

	button {
		display: inline-grid;
		place-items: center;
		width: 100%;
		height: 24px;
		padding: 0;
		color: var(--text-tertiary);
		cursor: pointer;
		background: none;
		border: 0;
		border-radius: calc(var(--radius-control) - 1px);
		transition:
			color var(--motion-quick) var(--ease-soft),
			background var(--motion-quick) var(--ease-soft);
	}

	.votes[data-row] button {
		width: 28px;
		height: 26px;
	}

	button:disabled {
		cursor: default;
	}

	@media (hover: hover) {
		.votes:not([data-mine]):has(button:not(:disabled):hover) {
			border-color: var(--border-strong);
		}

		button:not(:disabled):hover {
			color: var(--text-primary);
			background: var(--bg-tertiary);
		}
	}

	.score {
		display: block;
		min-width: 2ch;
		padding: 1px 0;
		font-size: 0.86rem;
		font-weight: 600;
		line-height: 1.2;
		color: var(--text-secondary);
		text-align: center;
		font-variant-numeric: tabular-nums;
	}

	.votes[data-row] .score {
		padding: 0 4px;
	}

	/*
	 * The way you voted: up wears the room's colour, as the Lab's upvote does;
	 * down is the plain ink, not a warning. The box's edge follows.
	 */
	.votes[data-mine='up'] {
		border-color: var(--room);
	}

	.up[aria-pressed='true'],
	.up[aria-pressed='true']:hover {
		color: var(--on-room);
		background: var(--room);
	}

	.votes[data-mine='down'] {
		border-color: var(--border-strong);
	}

	.down[aria-pressed='true'],
	.down[aria-pressed='true']:hover {
		color: var(--bg-primary);
		background: var(--text-secondary);
	}

	.votes[data-mine] .score {
		color: var(--text-primary);
	}

	/* A finger needs more to press than a pointer does. */
	@media (max-width: 760px) {
		button {
			height: 28px;
		}

		.votes[data-row] {
			height: 36px;
		}

		.votes[data-row] button {
			width: 32px;
			height: 30px;
		}
	}
</style>
