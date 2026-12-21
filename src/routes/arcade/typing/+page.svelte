<script lang="ts">
	import { bestFor, GAMES } from '#lib/arcade/board.ts';
	import GameSide, { bones as sideBones } from '#lib/arcade/GameSide.svelte';
	import {
		astray,
		letters,
		makeWords,
		newRun,
		result,
		SECONDS,
		take,
		verdictFor,
		type Result,
		type Run
	} from '#lib/arcade/typing.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { count } from '#lib/data/text.ts';
	import { roomById } from '#lib/rooms.ts';
	import RoomShell from '#lib/ui/RoomShell.svelte';

	const room = roomById('arcade')!;
	const game = GAMES.typing;

	/** How long a run lasts, in milliseconds. */
	const LIMIT = SECONDS * 1000;
	/** How many words are put up at a time, and how few may be left to type before more are. */
	const BATCH = 60;
	const AHEAD = 20;
	/** How many lines of words show at once. */
	const LINES = 3;
	/**
	 * How long after the clock stops the keyboard is let settle. Someone
	 * typing fast is still typing when the words go, and those keys should
	 * not scroll the page or start the next run.
	 */
	const SETTLE = 1000;
	/** How many of this visit's runs to show under the pad. */
	const SHOWN = 5;

	/**
	 * idle: nothing started. ready: the words are up and the clock waits for
	 * the first letter. running: it has been typed. done: time is up.
	 */
	type Phase = 'idle' | 'ready' | 'running' | 'done';

	let phase = $state<Phase>('idle');
	let run = $state.raw<Run>(newRun([]));
	/** How much of the run is left, in milliseconds. */
	let left = $state(LIMIT);
	/**
	 * What the last run came to, the best there was before it, and whether
	 * the rooms took it: they take nothing that rounds to no words at all,
	 * and nothing past what the board will believe (GAME_RANGE in
	 * src/lib/atproto/records.ts).
	 */
	let outcome = $state.raw<(Result & { saved: boolean; before: number | null }) | null>(null);
	/** This visit's runs in words a minute, latest last. */
	let runs = $state<number[]>([]);

	let startedAt = 0;
	let endedAt = 0;
	let ticker: ReturnType<typeof setInterval> | undefined;
	let settling: ReturnType<typeof setTimeout> | undefined;

	let view = $state<HTMLElement | null>(null);
	let list = $state<HTMLElement | null>(null);
	let again = $state<HTMLElement | null>(null);
	/** How far up the words have been moved, in pixels, to keep the one in hand in view. */
	let shift = $state(0);

	/** Which word is in hand. */
	const at = $derived(run.entered.length);
	/** The latest few runs, oldest first, for the row under the pad. */
	const recent = $derived(runs.slice(-SHOWN));

	// Leaving mid-run must not leave the clock ticking into nothing.
	$effect(() => () => {
		clearInterval(ticker);
		clearTimeout(settling);
	});

	/**
	 * Keeps the word in hand on the second line of the ones showing, once it
	 * is past the first, so the line just typed and the line to come are
	 * both in sight.
	 */
	function follow() {
		const word = list?.children[at] as HTMLElement | undefined;
		const first = list?.firstElementChild as HTMLElement | null | undefined;
		if (!word || !first || !view) return;
		shift = Math.max(0, word.offsetTop - first.offsetTop - view.clientHeight / LINES);
	}
	$effect(follow);

	function ready() {
		clearInterval(ticker);
		clearTimeout(settling);
		run = newRun(makeWords(BATCH));
		left = LIMIT;
		shift = 0;
		outcome = null;
		phase = 'ready';
	}

	function finish() {
		if (phase !== 'running') return;
		clearInterval(ticker);
		left = 0;
		endedAt = performance.now();
		const came = result(run);
		const before = bestFor(store.db.scores, 'typing', store.me?.id)?.value ?? null;
		outcome = { ...came, before, saved: store.addScore('typing', came.wpm) !== null };
		runs.push(came.wpm);
		phase = 'done';
		// Once the keyboard has settled it goes to "Play again", unless it has been put somewhere since.
		settling = setTimeout(() => {
			const held = document.activeElement;
			if (!held || held === document.body) again?.focus();
		}, SETTLE);
	}

	function tick() {
		left = Math.max(0, LIMIT - (performance.now() - startedAt));
		if (!left) finish();
	}

	/** What the field holds has changed to `value`. */
	function typed(value: string) {
		if (phase !== 'ready' && phase !== 'running') return;
		const now = performance.now();
		if (phase === 'ready') {
			// The clock starts with the first letter, not with a stray space.
			if (!value.trim()) return;
			startedAt = now;
			phase = 'running';
			ticker = setInterval(tick, 100);
		} else if (now - startedAt >= LIMIT) {
			// A key after time is up: the clock's own tick comes late in a tab that has been asleep.
			finish();
			return;
		}
		let next = take(run, value);
		if (next.words.length - next.entered.length < AHEAD) {
			next = {
				...next,
				words: [...next.words, ...makeWords(BATCH, Math.random, next.words.at(-1))]
			};
		}
		run = next;
	}

	/** Enter does what a space does, for a keyboard whose space is not where the thumb expects. */
	function enter(event: SubmitEvent) {
		event.preventDefault();
		typed(run.rest + ' ');
	}

	/** Keys still coming just after the clock has stopped go nowhere. */
	function settle(event: KeyboardEvent) {
		if (phase !== 'done' || performance.now() - endedAt >= SETTLE) return;
		if (event.key === ' ' || event.key === 'Enter') event.preventDefault();
	}

	/** Puts the keyboard where it is needed next. */
	const focus = (node: HTMLElement) => node.focus();
</script>

<svelte:window onkeydown={settle} onresize={follow} />

<RoomShell {room} title={game.name}>
	{#snippet bones()}
		<div class="game">
			<section>
				<div class="top">
					<!-- svelte-ignore a11y_missing_content (a stand-in for a heading) -->
					<h2><i class="bone" style:--bone-w="7em"></i></h2>
					<span class="clock mono"><i class="bone" style:--bone-w="6em"></i></span>
				</div>
				<div class="pad card" data-waiting></div>
				<ol class="runs">
					{#each { length: SHOWN }, i (i)}
						<li class="mono"><i class="bone" style:--bone-w="60%"></i></li>
					{/each}
				</ol>
				<p class="small">
					<i class="bone"></i>
					<i class="bone" style:--bone-w="46%"></i>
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
				<span class="clock mono">
					{phase === 'running'
						? `${Math.ceil(left / 1000)} s left`
						: phase === 'done'
							? 'Time’s up'
							: `${SECONDS} seconds`}
				</span>
			</div>

			<div class="pad card" data-phase={phase}>
				{#if phase === 'idle'}
					<div class="say">
						<strong>Type the words</strong>
						<span>
							You have {SECONDS} seconds, and the clock starts with your first letter. Put a space after
							each word.
						</span>
						<button class="btn" data-kind="primary" type="button" onclick={ready} {@attach focus}>
							Start
						</button>
					</div>
				{:else if phase === 'done' && outcome}
					<div class="say" role="status">
						<strong>{game.show(outcome.wpm)}</strong>
						<span>{verdictFor(outcome.wpm)}</span>
						<span class="small">
							{Math.floor(outcome.accuracy)}% of your letters were right. {count(
								outcome.right,
								'word'
							)} right, {outcome.wrong.toLocaleString()} wrong.
						</span>
						{#if !outcome.saved}
							<span>
								{Math.round(outcome.wpm) < 1
									? 'Nothing saved: get a word right to score.'
									: 'Nothing saved: that is faster than the board will believe.'}
							</span>
						{:else if outcome.before === null}
							<span class="small">Your first score on the board.</span>
						{:else if Math.round(outcome.wpm) > Math.round(outcome.before)}
							<span class="small">A new best, up from {game.show(outcome.before)}.</span>
						{:else}
							<span class="small">Your best is {game.show(outcome.before)}.</span>
						{/if}
						<button class="btn" data-kind="primary" type="button" onclick={ready} bind:this={again}>
							Play again
						</button>
					</div>
				{:else}
					<div class="typing">
						<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions (a press on the words puts the keyboard in the field, where a key already is) -->
						<div
							class="view"
							style:--lines={LINES}
							bind:this={view}
							onclick={() => document.getElementById('typed')?.focus()}
						>
							<div class="words" style:translate="0 {-shift}px" bind:this={list}>
								{#each run.words as word, i (i)}
									{#if i === at}
										{const here = $derived(Math.min(run.rest.length, word.length))}
										<span
											class="word"
											data-now
											data-astray={astray(word, run.rest) || undefined}
											data-end={here === word.length || undefined}
										>
											{#each letters(word, run.rest) as { letter, mark }, l (l)}<span
													data-mark={mark}
													data-caret={l === here || undefined}
												>
													{letter}
												</span>{/each}
										</span>
									{:else}
										<span
											class="word"
											data-done={i < at ? (run.entered[i] === word ? 'right' : 'wrong') : undefined}
										>
											{word}
										</span>
									{/if}
								{/each}
							</div>
						</div>
						<form onsubmit={enter}>
							<label class="sr-only" for="typed">Type the words, with a space after each</label>
							<input
								id="typed"
								class="field mono"
								type="text"
								autocomplete="off"
								autocorrect="off"
								autocapitalize="off"
								spellcheck="false"
								enterkeyhint="next"
								maxlength="24"
								placeholder={phase === 'ready' ? 'Start typing' : ''}
								bind:value={() => run.rest, typed}
								onpaste={(event) => event.preventDefault()}
								ondrop={(event) => event.preventDefault()}
								{@attach focus}
							/>
						</form>
					</div>
					<div class="time" aria-hidden="true">
						<i style:scale="{left / LIMIT} 1"></i>
					</div>
				{/if}
			</div>

			<ol class="runs" aria-label="Your last runs">
				{#each { length: SHOWN }, i (i)}
					{const wpm = $derived(recent[i])}
					<li class="mono" data-done={wpm !== undefined || undefined}>
						{wpm === undefined ? '·' : game.show(wpm)}
					</li>
				{/each}
			</ol>

			<p class="small muted">
				A space enters a word, and a word entered wrong counts for nothing: there is no going back
				to it. Your score is words a minute, counting five characters as a word, so higher is
				better. Every run that scores is saved, and the board keeps your best, so go again as often
				as you like.
			</p>
		</section>

		<aside>
			<GameSide game="typing" />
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

	.clock {
		color: var(--text-tertiary);
		font-variant-numeric: tabular-nums;
	}

	.pad {
		position: relative;
		display: grid;
		place-items: center;
		width: 100%;
		min-height: min(calc(var(--cell) * 9), 52dvh);
		padding: 24px;
		text-align: center;
		overflow: hidden;
	}

	.pad[data-phase='running'] {
		border-color: var(--room);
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

	.typing {
		display: grid;
		gap: 16px;
		width: min(100%, 42rem);
		text-align: left;
	}

	/* The words: a few lines of them, with the rest out of sight below. */
	.view {
		--line: 2.6rem;
		height: calc(var(--line) * var(--lines));
		overflow: hidden;
		cursor: text;
	}

	.words {
		position: relative;
		display: flex;
		flex-wrap: wrap;
		column-gap: 0.15em;
		font-family: var(--font-mono);
		/* Lined up by the character, so the face's own spacing (src/app.css, --mono-word). */
		word-spacing: normal;
		font-variant-ligatures: none;
		font-size: clamp(1.1rem, 2.4vw, 1.4rem);
		color: var(--text-secondary);
		transition: translate var(--motion-quick) var(--ease-soft);
		user-select: none;
		-webkit-user-select: none;
	}

	/* A word is as tall as its letters, and the space round it makes up the line. */
	.word {
		position: relative;
		margin-block: calc((var(--line) - 1.6em) / 2);
		padding: 0 0.3em;
		line-height: 1.6;
		white-space: nowrap;
		border-radius: var(--radius-control);
	}

	.word[data-done='right'] {
		color: var(--text-faint);
	}

	.word[data-done='wrong'],
	.word span[data-mark='wrong'] {
		color: var(--danger);
		text-decoration: underline;
		text-decoration-thickness: 2px;
		text-underline-offset: 4px;
	}

	.word[data-now] {
		background: color-mix(in srgb, var(--room) 16%, transparent);
	}

	.word[data-now][data-astray] {
		background: color-mix(in srgb, var(--danger) 14%, transparent);
	}

	.word span[data-mark='right'] {
		color: var(--text-primary);
	}

	/* Where the next letter goes: a line before it, or after the last one when the word is all typed. */
	.word span[data-caret] {
		box-shadow: -2px 0 0 var(--text-primary);
	}

	.word[data-end]::after {
		content: '';
		position: absolute;
		inset: 15% 0.3em 15% auto;
		width: 2px;
		margin-right: -2px;
		background: var(--text-primary);
	}

	.typing .field {
		font-size: 1.3rem;
		letter-spacing: 0.04em;
	}

	/* How much of the run is left. */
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
		transition: scale 100ms linear;
	}

	.runs {
		display: grid;
		grid-template-columns: repeat(5, minmax(0, 1fr));
		gap: 8px;
	}

	.runs .bone {
		margin-inline: auto;
	}

	.runs li {
		padding: 8px 4px;
		text-align: center;
		color: var(--text-faint);
		background: var(--bg-elevated);
		border: 1px solid var(--border-subtle);
		border-radius: var(--radius-control);
	}

	.runs li[data-done] {
		color: var(--text-primary);
		border-color: var(--border-medium);
	}

	@media (max-width: 760px) {
		.game {
			grid-template-columns: minmax(0, 1fr);
			gap: 16px;
		}

		.pad {
			padding: 16px;
		}

		/* The keyboard covers the foot of the pad, so the words and the field go to the top of it. */
		.pad[data-phase='ready'],
		.pad[data-phase='running'] {
			align-items: start;
		}

		.view {
			--line: 2.3rem;
		}
	}
</style>
