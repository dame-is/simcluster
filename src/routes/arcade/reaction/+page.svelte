<script lang="ts">
	import { bestFor, GAMES } from '#lib/arcade/board.ts';
	import { nextDelay, ROUNDS, summarise, verdictFor } from '#lib/arcade/reaction.ts';
	import Scoreboard, { bones as boardBones } from '#lib/arcade/Scoreboard.svelte';
	import { store } from '#lib/data/store.svelte.ts';
	import { roomById } from '#lib/rooms.ts';
	import RoomShell from '#lib/ui/RoomShell.svelte';

	const room = roomById('arcade')!;
	const game = GAMES.reaction;

	/**
	 * idle: nothing started. waiting: the pad will change, not yet. go: it has
	 * changed, the clock is running. early: pressed before it changed. between:
	 * a round is timed, the next has not begun. done: all rounds in.
	 */
	type Phase = 'idle' | 'waiting' | 'go' | 'early' | 'between' | 'done';

	let phase = $state<Phase>('idle');
	let times = $state<number[]>([]);

	let timer: ReturnType<typeof setTimeout> | undefined;
	let shownAt = 0;

	const summary = $derived(summarise(times));
	const best = $derived(bestFor(store.db.scores, 'reaction', store.me?.id));

	// Leaving mid-wait must not leave the timer to fire into nothing.
	$effect(() => () => clearTimeout(timer));

	function wait() {
		phase = 'waiting';
		clearTimeout(timer);
		timer = setTimeout(() => {
			phase = 'go';
			// Time from the frame that shows the change, not from when it was asked for.
			requestAnimationFrame(() => (shownAt = performance.now()));
		}, nextDelay());
	}

	function press(now: number) {
		if (phase === 'idle' || phase === 'between' || phase === 'early') return wait();
		if (phase === 'done') {
			times = [];
			return wait();
		}
		if (phase === 'waiting') {
			clearTimeout(timer);
			phase = 'early';
			return;
		}
		// go
		if (!shownAt) return;
		times.push(Math.max(1, now - shownAt));
		shownAt = 0;
		if (times.length < ROUNDS) {
			phase = 'between';
			return;
		}
		phase = 'done';
		const average = summarise(times)!.average;
		store.addScore('reaction', average);
	}

	const last = $derived(times.at(-1));
</script>

<RoomShell {room} title={game.name}>
	{#snippet bones()}
		<div class="game">
			<section>
				<div class="top">
					<!-- svelte-ignore a11y_missing_content (a stand-in for a heading) -->
					<h2><i class="bone" style:--bone-w="7.5em"></i></h2>
					<span class="round mono"><i class="bone" style:--bone-w="7em"></i></span>
				</div>
				<div class="pad card" data-waiting></div>
				<ol class="rounds">
					{#each { length: ROUNDS }, i (i)}
						<li class="mono"><i class="bone" style:--bone-w="60%"></i></li>
					{/each}
				</ol>
				<p class="small">
					<i class="bone"></i>
					<i class="bone" style:--bone-w="38%"></i>
				</p>
			</section>
			<aside>
				<div class="card side">
					<p class="best">
						<span class="small"><i class="bone" style:--bone-w="5em"></i></span>
						<strong class="mono"><i class="bone" style:--bone-w="3.4em"></i></strong>
					</p>
					{@render boardBones(5)}
				</div>
			</aside>
		</div>
	{/snippet}

	<div class="game">
		<section>
			<div class="top">
				<h2 class="display">{game.name}</h2>
				<span class="round mono">
					{phase === 'done'
						? `${ROUNDS} of ${ROUNDS}`
						: `Round ${Math.min(ROUNDS, times.length + 1)} of ${ROUNDS}`}
				</span>
			</div>

			<button
				class="pad card"
				type="button"
				data-phase={phase}
				onpointerdown={(event) => {
					if (!event.button) press(event.timeStamp);
				}}
				onclick={(event) => {
					// A press that did not come from a pointer: the keyboard, or assistive technology.
					if (event.detail === 0) press(performance.now());
				}}
			>
				<span role="status">
					{#if phase === 'idle'}
						<strong>Press to start</strong>
						<span>When this lights up, press as fast as you can.</span>
					{:else if phase === 'waiting'}
						<strong>Wait for it</strong>
					{:else if phase === 'go'}
						<strong>Press!</strong>
					{:else if phase === 'early'}
						<strong>Too soon</strong>
						<span>Press to try that round again.</span>
					{:else if phase === 'between'}
						<strong class="mono">{Math.round(last ?? 0)} ms</strong>
						<span>Press for round {times.length + 1}.</span>
					{:else if summary}
						<strong class="mono">{game.show(summary.average)}</strong>
						<span>{verdictFor(summary.average)} Fastest round: {Math.round(summary.best)} ms.</span>
						<span>Press to play again.</span>
					{/if}
				</span>
			</button>

			<ol class="rounds" aria-label="Rounds so far">
				{#each { length: ROUNDS }, i (i)}
					<li class="mono" data-done={times[i] !== undefined || undefined}>
						{times[i] !== undefined ? `${Math.round(times[i])} ms` : '·'}
					</li>
				{/each}
			</ol>

			<p class="small muted">
				Five rounds, averaged. Lower is better. A screen and a mouse each add a few milliseconds of
				their own, so compare yourself with yourself.
			</p>
		</section>

		<aside>
			<div class="card side">
				<p class="best">
					<span class="small muted">Your best</span>
					<strong class="mono">{best ? game.show(best.value) : 'none yet'}</strong>
				</p>
				<Scoreboard game="reaction" />
			</div>
		</aside>
	</div>
</RoomShell>

<style>
	.game {
		display: grid;
		grid-template-columns: minmax(0, 1fr) calc(var(--cell) * 8);
		gap: var(--cell);
		align-items: start;
	}

	section {
		display: grid;
		gap: 12px;
	}

	.top {
		display: flex;
		align-items: baseline;
		gap: 12px;
		height: var(--cell);
	}

	h2 {
		flex: 1;
		font-size: 1.5rem;
	}

	.round {
		color: var(--text-tertiary);
	}

	.pad {
		display: grid;
		place-items: center;
		width: 100%;
		height: min(calc(var(--cell) * 10), 52dvh);
		padding: 24px;
		text-align: center;
		cursor: pointer;
		touch-action: manipulation;
		user-select: none;
		-webkit-tap-highlight-color: transparent;
	}

	.pad > span {
		display: grid;
		gap: 6px;
		color: var(--text-secondary);
	}

	.pad strong {
		font-family: var(--font-display);
		font-variation-settings: var(--display-axes);
		font-size: clamp(2rem, 6vw, 3.4rem);
		font-weight: var(--display-weight);
		line-height: 1.05;
		letter-spacing: var(--display-tracking);
		color: var(--text-primary);
	}

	/* The pad before the room is open: there to see, not yet to press. */
	.pad[data-waiting] {
		cursor: default;
	}

	.rounds .bone {
		margin-inline: auto;
	}

	.pad[data-phase='waiting'] {
		background: var(--bg-tertiary);
		border-color: var(--border-strong);
	}

	.pad[data-phase='go'] {
		background: var(--go);
		border-color: var(--go);
	}

	.pad[data-phase='go'] strong {
		color: var(--on-go);
	}

	.pad[data-phase='early'] {
		background: var(--danger-soft);
		border-color: var(--danger-border);
	}

	.rounds {
		display: grid;
		grid-template-columns: repeat(5, minmax(0, 1fr));
		gap: 8px;
	}

	.rounds li {
		padding: 8px 4px;
		text-align: center;
		color: var(--text-faint);
		background: var(--bg-elevated);
		border: 1px solid var(--border-subtle);
		border-radius: var(--radius-control);
	}

	.rounds li[data-done] {
		color: var(--text-primary);
		border-color: var(--border-medium);
	}

	.side {
		display: grid;
		gap: 16px;
		padding: 18px;
	}

	.best {
		display: grid;
	}

	.best strong {
		font-size: 1.5rem;
		font-weight: 500;
	}

	@media (max-width: 760px) {
		.game {
			grid-template-columns: minmax(0, 1fr);
			gap: 16px;
		}
	}
</style>
