<script lang="ts">
	import { GAMES } from '#lib/arcade/board.ts';
	import GameSide, { bones as sideBones } from '#lib/arcade/GameSide.svelte';
	import {
		check,
		digitsOf,
		LONGEST,
		makeNumber,
		showFor,
		START,
		verdictFor,
		type Mark
	} from '#lib/arcade/numbers.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { count } from '#lib/data/text.ts';
	import { roomById } from '#lib/rooms.ts';
	import RoomShell from '#lib/ui/RoomShell.svelte';

	const room = roomById('arcade')!;
	const game = GAMES.numbers;

	/**
	 * idle: nothing started. showing: the number is up. typing: it has gone,
	 * and is being typed back. right: it was, and the next is a digit longer.
	 * over: it was not, or there are no longer numbers to give.
	 */
	type Phase = 'idle' | 'showing' | 'typing' | 'right' | 'over';

	let phase = $state<Phase>('idle');
	/** How many digits the number in play has. */
	let digits = $state(START);
	let number = $state('');
	let typed = $state('');
	/** The longest number typed back right this run. */
	let held = $state(0);
	/** The number that ended the run, digit by digit, and what was typed for it. */
	let missed = $state<{ marks: Mark[]; typed: string } | null>(null);

	let timer: ReturnType<typeof setTimeout> | undefined;
	// Leaving while a number is up must not leave the timer to fire into nothing.
	$effect(() => () => clearTimeout(timer));

	function show() {
		number = makeNumber(digits);
		typed = '';
		phase = 'showing';
		clearTimeout(timer);
		timer = setTimeout(() => (phase = 'typing'), showFor(digits));
	}

	function start() {
		digits = START;
		held = 0;
		missed = null;
		show();
	}

	function next() {
		digits++;
		show();
	}

	function submit(event: SubmitEvent) {
		event.preventDefault();
		if (phase !== 'typing' || !digitsOf(typed)) return;
		const result = check(number, typed);
		if (result.right) {
			held = digits;
			if (digits < LONGEST) {
				phase = 'right';
				return;
			}
		} else {
			missed = { marks: result.marks, typed: digitsOf(typed) };
		}
		phase = 'over';
		if (held) store.addScore('numbers', held);
	}

	/** Puts the keyboard where it is needed next. */
	const focus = (node: HTMLElement) => node.focus();
</script>

<RoomShell {room} title={game.name}>
	{#snippet bones()}
		<div class="game">
			<section>
				<div class="top">
					<!-- svelte-ignore a11y_missing_content (a stand-in for a heading) -->
					<h2><i class="bone" style:--bone-w="8em"></i></h2>
					<span class="level mono"><i class="bone" style:--bone-w="5em"></i></span>
				</div>
				<div class="pad card" data-waiting></div>
				<p class="small">
					<i class="bone"></i>
					<i class="bone" style:--bone-w="40%"></i>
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
				{#if phase !== 'idle'}
					<span class="level mono">{count(digits, 'digit')}</span>
				{/if}
			</div>

			<div class="pad card" data-phase={phase}>
				{#if phase === 'idle'}
					<div class="say">
						<strong>Remember the number</strong>
						<span>It shows for a moment, then you type it back. It starts at {START} digits.</span>
						<button class="btn" data-kind="primary" type="button" onclick={start} {@attach focus}>
							Start
						</button>
					</div>
				{:else if phase === 'showing'}
					<p class="number" style:--length={digits} aria-live="polite">{number}</p>
					<div class="time" aria-hidden="true">
						<i style:animation-duration="{showFor(digits)}ms"></i>
					</div>
				{:else if phase === 'typing'}
					<form class="say" onsubmit={submit}>
						<label for="typed"><strong>What was the number?</strong></label>
						<input
							id="typed"
							class="field mono"
							type="text"
							inputmode="numeric"
							autocomplete="off"
							autocorrect="off"
							spellcheck="false"
							enterkeyhint="done"
							maxlength={LONGEST + 40}
							bind:value={typed}
							{@attach focus}
						/>
						<button class="btn" data-kind="primary" type="submit" disabled={!digitsOf(typed)}>
							Check
						</button>
					</form>
				{:else if phase === 'right'}
					<div class="say" role="status">
						<strong>Right</strong>
						<span>The next one is {digits + 1} digits.</span>
						<button class="btn" data-kind="primary" type="button" onclick={next} {@attach focus}>
							Next number
						</button>
					</div>
				{:else}
					<div class="say" role="status">
						{#if missed}
							<p class="number marked" style:--length={digits}>
								{#each missed.marks as mark, i (i)}<span data-wrong={!mark.right || undefined}>
										{mark.digit}
									</span>{/each}
							</p>
							<span class="small">
								You typed <span class="mono">{missed.typed}</span>.
							</span>
						{:else}
							<strong>All {LONGEST} digits.</strong>
						{/if}
						{#if held}
							<strong>{game.show(held)}</strong>
							<span>{verdictFor(held)}</span>
						{:else}
							<span>Nothing saved: get the first one right to score.</span>
						{/if}
						<button class="btn" data-kind="primary" type="button" onclick={start} {@attach focus}>
							Play again
						</button>
					</div>
				{/if}
			</div>

			<p class="small muted">
				Each number you get right is followed by one a digit longer, shown a little longer. One
				wrong digit ends the run, and your score is the longest number you typed back right.
			</p>
		</section>

		<aside>
			<GameSide game="numbers" />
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

	.level {
		color: var(--text-tertiary);
	}

	.pad {
		position: relative;
		display: grid;
		place-items: center;
		width: 100%;
		min-height: min(calc(var(--cell) * 10), 52dvh);
		padding: 24px;
		text-align: center;
		overflow: hidden;
	}

	/* The pad before the room is open. */
	.pad[data-waiting] {
		min-height: min(calc(var(--cell) * 10), 52dvh);
	}

	.say {
		display: grid;
		justify-items: center;
		gap: 10px;
		width: min(100%, 26rem);
		color: var(--text-secondary);
	}

	.say strong {
		font-family: var(--font-display);
		font-variation-settings: var(--display-axes);
		font-size: clamp(1.6rem, 4.5vw, 2.4rem);
		font-weight: var(--display-weight);
		line-height: 1.1;
		letter-spacing: var(--display-tracking);
		color: var(--text-primary);
	}

	.say .field {
		font-size: 1.4rem;
		text-align: center;
		letter-spacing: 0.08em;
	}

	.number {
		max-width: 100%;
		font-family: var(--font-mono);
		/* Read digit by digit, spread on purpose, so the face's own word spacing (src/app.css, --mono-word). */
		word-spacing: normal;
		/* Smaller the longer it gets, so a long number still fits on a line or two. */
		font-size: clamp(1.4rem, calc(28rem / (var(--length) + 2)), 4.2rem);
		font-weight: 600;
		line-height: 1.15;
		letter-spacing: 0.06em;
		color: var(--text-primary);
		overflow-wrap: anywhere;
		user-select: none;
		-webkit-user-select: none;
	}

	.marked span[data-wrong] {
		color: var(--danger);
		text-decoration: underline;
		text-decoration-thickness: 3px;
		text-underline-offset: 6px;
	}

	/* How long the number has left on show. */
	.time {
		position: absolute;
		inset: auto 0 0;
		height: 6px;
		background: var(--bg-tertiary);
	}

	.time i {
		display: block;
		height: 100%;
		background: var(--room);
		transform-origin: left;
		animation-name: run-down;
		animation-timing-function: linear;
		animation-fill-mode: forwards;
	}

	@keyframes run-down {
		from {
			transform: scaleX(1);
		}
		to {
			transform: scaleX(0);
		}
	}

	@media (max-width: 760px) {
		.game {
			grid-template-columns: minmax(0, 1fr);
			gap: 16px;
		}
	}
</style>
