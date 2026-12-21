<script lang="ts">
	import type { Direction, Tally } from './community.ts';

	/**
	 * Voting on a post or comment: up, the score, down. Pressing the way
	 * you already voted takes the vote back. The vote shows the moment it is
	 * pressed, and goes back to what was saved if it doesn't save.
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

	async function press(direction: Direction) {
		if (want !== undefined || disabled) return;
		want = mine === direction ? null : direction;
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
		onclick={() => press('up')}
	>
		<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
			<path d="M8 3 2.5 9.5h3.5V13h4V9.5h3.5Z" fill="currentColor" />
		</svg>
		<span class="sr-only">Vote {what} up</span>
	</button>
	<span class="score mono" title="{tally.up} up, {tally.down} down">
		{score}<span class="sr-only"> points</span>
	</span>
	<button
		class="down"
		type="button"
		aria-pressed={mine === 'down'}
		disabled={disabled || want !== undefined}
		title={mine === 'down' ? 'Take your vote back' : 'Vote down'}
		onclick={() => press('down')}
	>
		<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
			<path d="M8 13 2.5 6.5h3.5V3h4v3.5h3.5Z" fill="currentColor" />
		</svg>
		<span class="sr-only">Vote {what} down</span>
	</button>
</div>

<style>
	.votes {
		display: inline-grid;
		justify-items: center;
		align-content: start;
		gap: 2px;
		min-width: 36px;
	}

	.votes[data-row] {
		display: inline-flex;
		align-items: center;
		gap: 2px;
		min-width: 0;
	}

	button {
		display: inline-grid;
		place-items: center;
		width: 32px;
		height: 28px;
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

	button:disabled {
		cursor: default;
	}

	@media (hover: hover) {
		button:not(:disabled):hover {
			color: var(--text-primary);
			background: var(--bg-secondary);
		}
	}

	/* The way you voted wears the room's colour; down is drawn in the plain ink, not as a warning. */
	.up[aria-pressed='true'] {
		color: var(--on-room);
		background: var(--room);
	}

	.down[aria-pressed='true'] {
		color: var(--bg-primary);
		background: var(--text-secondary);
	}

	.score {
		min-width: 2ch;
		font-size: 0.9rem;
		font-weight: 700;
		text-align: center;
		font-variant-numeric: tabular-nums;
	}

	.votes[data-mine='up'] .score {
		color: var(--text-primary);
	}
</style>
