<script lang="ts">
	import { GAMES } from '#lib/arcade/board.ts';
	import GameSide, { bones as sideBones } from '#lib/arcade/GameSide.svelte';
	import { asSeconds, judge, SETTLE, verdictFor } from '#lib/arcade/seconds.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { roomById } from '#lib/rooms.ts';
	import RoomShell from '#lib/ui/RoomShell.svelte';

	const room = roomById('arcade')!;
	const game = GAMES.seconds;

	/** idle: nothing started. counting: the clock is running, out of sight. done: stopped. */
	type Phase = 'idle' | 'counting' | 'done';
	type Try = { elapsed: number } & ReturnType<typeof judge>;

	/** How many of this visit's tries to show under the pad. */
	const SHOWN = 5;

	let phase = $state<Phase>('idle');
	/** This visit's tries, latest last. */
	let tries = $state<Try[]>([]);
	let startedAt = 0;

	const last = $derived(tries.at(-1));
	/** The latest few, oldest first, for the row under the pad. */
	const recent = $derived(tries.slice(-SHOWN));

	function press(now: number) {
		if (phase !== 'counting') {
			startedAt = now;
			phase = 'counting';
			return;
		}
		const elapsed = now - startedAt;
		if (elapsed < SETTLE) return;
		const judged = judge(elapsed);
		tries.push({ elapsed, ...judged });
		phase = 'done';
		store.addScore('seconds', judged.off);
	}

	const signed = (t: Try) =>
		t.side === 'exact' ? '±0.000' : `${t.side === 'early' ? '−' : '+'}${(t.off / 1000).toFixed(3)}`;
</script>

<RoomShell {room} title={game.name}>
	{#snippet bones()}
		<div class="game">
			<section>
				<div class="top">
					<!-- svelte-ignore a11y_missing_content (a stand-in for a heading) -->
					<h2><i class="bone" style:--bone-w="6.5em"></i></h2>
				</div>
				<div class="pad card" data-waiting></div>
				<ol class="tries">
					{#each { length: SHOWN }, i (i)}
						<li class="mono"><i class="bone" style:--bone-w="60%"></i></li>
					{/each}
				</ol>
				<p class="small">
					<i class="bone"></i>
					<i class="bone" style:--bone-w="42%"></i>
				</p>
			</section>
			<aside>
				{@render sideBones()}
			</aside>
		</div>
	{/snippet}

	<div class="game">
		<section>
			<div class="top">
				<h2 class="display">{game.name}</h2>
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
						<span>Then press again when you think ten seconds have passed.</span>
					{:else if phase === 'counting'}
						<strong>Counting</strong>
						<span>Press at ten.</span>
					{:else if last}
						<strong class="mono">{asSeconds(last.elapsed)}</strong>
						<span>
							{last.side === 'exact'
								? 'Exactly ten.'
								: `${game.show(last.off).replace(' off', '')} ${last.side}.`}
							{verdictFor(last.off)}
						</span>
						<span>Press to try again.</span>
					{/if}
				</span>
			</button>

			<ol class="tries" aria-label="Your last tries">
				{#each { length: SHOWN }, i (i)}
					{const t = $derived(recent[i])}
					<li class="mono" data-done={t !== undefined || undefined}>
						{t ? signed(t) : '·'}
					</li>
				{/each}
			</ol>

			<p class="small muted">
				No clock shows while it runs: count however you like. Your score is how far from ten seconds
				you stopped, early or late the same, so lower is better.
			</p>
		</section>

		<aside>
			<GameSide game="seconds" />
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

	.pad[data-phase='counting'] {
		background: var(--bg-tertiary);
		border-color: var(--border-strong);
	}

	.tries {
		display: grid;
		grid-template-columns: repeat(5, minmax(0, 1fr));
		gap: 8px;
	}

	.tries .bone {
		margin-inline: auto;
	}

	.tries li {
		padding: 8px 4px;
		text-align: center;
		color: var(--text-faint);
		background: var(--bg-elevated);
		border: 1px solid var(--border-subtle);
		border-radius: var(--radius-control);
	}

	.tries li[data-done] {
		color: var(--text-primary);
		border-color: var(--border-medium);
	}

	@media (max-width: 760px) {
		.game {
			grid-template-columns: minmax(0, 1fr);
			gap: 16px;
		}
	}
</style>
