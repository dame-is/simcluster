<script lang="ts">
	import { bestFor, GAMES } from '#lib/arcade/board.ts';
	import GameSide, { bones as sideBones } from '#lib/arcade/GameSide.svelte';
	import { MODES } from '#lib/arcade/modes.ts';
	import {
		LICENCE,
		pickPassage,
		pickSentences,
		SITE,
		SOURCES,
		type Source
	} from '#lib/arcade/texts.ts';
	import { picked } from '#lib/arcade/typing.svelte.ts';
	import {
		astray,
		letters,
		makeWords,
		missed,
		newRun,
		over,
		result,
		slip,
		take,
		verdictFor,
		type Result,
		type Run,
		type Slip
	} from '#lib/arcade/typing.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { count } from '#lib/data/text.ts';
	import { TYPING_MODES, type TypingMode } from '#lib/data/types.ts';
	import { roomById } from '#lib/rooms.ts';
	import RoomShell from '#lib/ui/RoomShell.svelte';

	const room = roomById('arcade')!;
	const game = GAMES.typing;

	/** How many words are put up at a time, and how few may be left to type before more are. */
	const BATCH = 60;
	const AHEAD = 20;
	/** How many lines of words show at once. */
	const LINES = 3;
	/**
	 * How long the keyboard has to be quiet after a run before it is taken to
	 * have settled. Someone typing fast is still typing when the words go,
	 * most of all when a mistake has ended the run, and those keys should not
	 * scroll the page, start the next run or set off one of the site's
	 * shortcuts, some of which are a single letter.
	 */
	const SETTLE = 1000;
	/** How many of this visit's runs to show under the pad. */
	const SHOWN = 5;
	/** How far into a run its speed is first shown: before that a letter either way swings it wildly. */
	const FAIR = 3000;
	/** How many of the words that were missed to name after a run. */
	const NAMED = 6;

	/**
	 * idle: nothing started. ready: the words are up and the clock waits for
	 * the first letter. running: it has been typed. done: the run is over.
	 */
	type Phase = 'idle' | 'ready' | 'running' | 'done';

	let phase = $state<Phase>('idle');
	let run = $state.raw<Run>(newRun([]));
	/** How long the run has been going, in milliseconds. */
	let elapsed = $state(0);
	/**
	 * What the last run came to, the best there was before it at the same
	 * mode, and whether the rooms took it: they take nothing that rounds to
	 * no words at all, and nothing past what the board will believe
	 * (GAME_RANGE in src/lib/atproto/records.ts).
	 */
	type Outcome = Result & {
		saved: boolean;
		before: number | null;
		/** How long it took, in milliseconds. */
		ms: number;
		missed: Slip[];
		/** The mistake that ended it, in No mistakes. */
		slip: Slip | null;
	};
	let outcome = $state.raw<Outcome | null>(null);
	/** This visit's runs, latest last. */
	let runs = $state<{ mode: TypingMode; value: number }[]>([]);
	/** The passage that is up, or was last. */
	let passage = $state.raw<{ text: string; source: Source } | null>(null);
	/** The sentences this run has had. */
	let sentences: string[] = [];

	let startedAt = 0;
	let ticker: ReturnType<typeof setInterval> | undefined;
	let settling: ReturnType<typeof setTimeout> | undefined;

	let view = $state<HTMLElement | null>(null);
	let list = $state<HTMLElement | null>(null);
	let field = $state<HTMLInputElement | null>(null);
	let again = $state<HTMLElement | null>(null);
	let modes = $state<HTMLElement | null>(null);
	/** How far up the words have been moved, in pixels, to keep the one in hand in view. */
	let shift = $state(0);

	const mode = $derived(MODES[picked.mode]);
	/** How long a run lasts, in milliseconds. A passage lasts until it is typed. */
	const limit = $derived(mode.seconds === null ? Infinity : mode.seconds * 1000);
	/** Which word is in hand. */
	const at = $derived(run.entered.length);
	/** How much of the run is left, from 1 down to 0: of the time, or of a passage's words. */
	const left = $derived(
		mode.seconds === null
			? 1 - at / Math.max(1, run.words.length)
			: Math.max(0, 1 - elapsed / limit)
	);
	/** The latest few runs at this mode, oldest first, for the row under the pad. */
	const recent = $derived(runs.filter((r) => r.mode === picked.mode).slice(-SHOWN));

	/**
	 * What a run comes to after `ms`. No mistakes counts words typed, not how
	 * fast, so it is always worked out over the whole of its minute.
	 */
	const scored = (of: Run, ms: number) => result(of, of.mode === 'flawless' ? limit : ms);

	/** What stands at the head of the page: how long a run is, how it is going, or that it is over. */
	const clock = $derived.by(() => {
		if (phase === 'done') return outcome?.slip ? 'A slip' : mode.seconds ? 'Time’s up' : 'Finished';
		if (phase !== 'running') return mode.seconds ? `${mode.seconds} seconds` : 'To the end';
		const time = mode.seconds
			? `${Math.ceil((limit - elapsed) / 1000)} s left`
			: `${Math.floor(elapsed / 1000)} s`;
		return elapsed < FAIR ? time : `${mode.show(scored(run, elapsed).wpm)} · ${time}`;
	});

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

	/** The words a run starts with: all of a passage, or the first batch of the others. */
	function firstWords(): string[] {
		sentences = [];
		if (picked.mode === 'passage') {
			passage = pickPassage(Math.random, passage?.text);
			return passage.text.split(' ');
		}
		return moreWords();
	}

	/** Another batch for a run that is going, after the word `last`. */
	function moreWords(last?: string): string[] {
		if (picked.mode === 'words') return makeWords(BATCH, Math.random, last);
		const more = pickSentences(BATCH, Math.random, sentences);
		sentences.push(...more);
		return more.join(' ').split(' ');
	}

	function ready() {
		clearInterval(ticker);
		clearTimeout(settling);
		run = newRun(firstWords(), picked.mode);
		elapsed = 0;
		shift = 0;
		outcome = null;
		phase = 'ready';
		// Already there when a run is started over: a new field takes the keyboard by itself.
		field?.focus();
	}

	/** Picks a way of playing. A run that is going is dropped, and nothing of it is saved. */
	function pick(id: TypingMode) {
		if (picked.mode === id) return;
		clearInterval(ticker);
		clearTimeout(settling);
		picked.mode = id;
		outcome = null;
		phase = 'idle';
	}

	/** The run is over, `ms` after its first letter. */
	function finish(ms: number) {
		if (phase !== 'running') return;
		clearInterval(ticker);
		elapsed = ms;
		const id = picked.mode;
		const came = scored(run, ms);
		const before = bestFor(store.db.scores, 'typing', store.me?.id, id)?.value ?? null;
		outcome = {
			...came,
			before,
			ms,
			missed: missed(run),
			slip: id === 'flawless' ? slip(run) : null,
			saved: store.addScore('typing', came.wpm, id) !== null
		};
		runs.push({ mode: id, value: came.wpm });
		phase = 'done';
		quieten();
	}

	/** Whether the keyboard is nowhere in particular, as it is once the field has gone. */
	const loose = () => !document.activeElement || document.activeElement === document.body;

	/** Waits for the keyboard to settle, and then gives it to "Play again", unless it has been put somewhere since. */
	function quieten() {
		clearTimeout(settling);
		settling = setTimeout(() => {
			settling = undefined;
			if (loose()) again?.focus();
		}, SETTLE);
	}

	function tick() {
		elapsed = Math.min(limit, performance.now() - startedAt);
		if (elapsed >= limit) finish(limit);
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
		} else if (now - startedAt >= limit) {
			// A key after time is up: the clock's own tick comes late in a tab that has been asleep.
			finish(limit);
			return;
		}
		let next = take(run, value);
		if (next.mode !== 'passage' && next.words.length - next.entered.length < AHEAD) {
			next = { ...next, words: [...next.words, ...moreWords(next.words.at(-1))] };
		}
		run = next;
		if (over(next)) finish(now - startedAt);
	}

	/** Enter does what a space does, for a keyboard whose space is not where the thumb expects. */
	function enter(event: SubmitEvent) {
		event.preventDefault();
		typed(run.rest + ' ');
	}

	/**
	 * Keys still coming just after a run go nowhere, and put off the settling.
	 * Heard on the way down, before the site's own shortcuts hear them.
	 */
	function settle(event: KeyboardEvent) {
		if (phase !== 'done' || settling === undefined || !loose()) return;
		if (event.ctrlKey || event.metaKey || event.altKey) return;
		if (event.key.length > 1 && event.key !== 'Enter') return;
		event.preventDefault();
		quieten();
	}

	/** Puts the keyboard where it is needed next, unless it is going along the modes. */
	const focus = (node: HTMLElement) => {
		if (!modes?.contains(document.activeElement)) node.focus();
	};
</script>

<svelte:window onkeydowncapture={settle} onresize={follow} />

{#snippet credit({ title, by, year, path }: Source)}
	<a href="{SITE}{path}" target="_blank" rel="noopener noreferrer">{title}</a>
	by {by}{year ? `, ${year}` : ''}
{/snippet}

<RoomShell {room} title={game.name}>
	{#snippet bones()}
		<div class="game">
			<section>
				<div class="top">
					<!-- svelte-ignore a11y_missing_content (a stand-in for a heading) -->
					<h2><i class="bone" style:--bone-w="7em"></i></h2>
					<span class="clock mono"><i class="bone" style:--bone-w="6em"></i></span>
				</div>
				<div class="modes">
					{#each TYPING_MODES as id (id)}
						<i
							class="bone"
							data-shape="block"
							style:--bone-w="{MODES[id].name.length * 0.6 + 1.6}em"
						></i>
					{/each}
				</div>
				<div class="pad card" data-waiting></div>
				<ol class="runs">
					{#each { length: SHOWN }, i (i)}
						<li class="mono"><i class="bone" style:--bone-w="60%"></i></li>
					{/each}
				</ol>
				<p class="small"><i class="bone" style:--bone-w="11em"></i></p>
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
				<span class="clock mono">{clock}</span>
			</div>

			<div class="modes" role="group" aria-label="What to type" bind:this={modes}>
				{#each TYPING_MODES as id (id)}
					<button
						class="btn"
						data-size="small"
						type="button"
						aria-pressed={picked.mode === id}
						onclick={() => pick(id)}
					>
						{MODES[id].name}
					</button>
				{/each}
			</div>

			<div class="pad card" data-phase={phase}>
				{#if phase === 'idle'}
					<div class="say">
						<strong>{mode.name}</strong>
						<span>{mode.how}</span>
						<button class="btn" data-kind="primary" type="button" onclick={ready} {@attach focus}>
							Start
						</button>
					</div>
				{:else if phase === 'done' && outcome}
					<div class="say" role="status">
						<strong>{mode.show(outcome.wpm)}</strong>
						{#if picked.mode === 'flawless'}
							<span>
								{#if outcome.slip}
									You typed “{outcome.slip.typed}” where it says “{outcome.slip.word}”.
								{:else}
									A whole minute without a mistake.
								{/if}
							</span>
						{:else}
							<span>{verdictFor(outcome.wpm)}</span>
							<span class="small">
								{Math.floor(outcome.accuracy)}% of your letters were right.
								{#if picked.mode === 'passage'}
									{count(run.words.length, 'word')} in {(outcome.ms / 1000).toFixed(1)} seconds.
								{:else}
									{count(outcome.right, 'word')} right, {outcome.wrong.toLocaleString()} wrong.
								{/if}
							</span>
						{/if}
						{#if outcome.missed.length && picked.mode !== 'flawless'}
							<span class="small">
								Missed: {outcome.missed
									.slice(0, NAMED)
									.map((m) => `“${m.word}”`)
									.join(' ')}{outcome.missed.length > NAMED
									? ` and ${(outcome.missed.length - NAMED).toLocaleString()} more`
									: ''}
							</span>
						{/if}
						{#if picked.mode === 'passage' && passage}
							<span class="small">
								From {@render credit(passage.source)}.
							</span>
						{/if}
						{#if !outcome.saved}
							<span>
								{Math.round(outcome.wpm) < 1
									? 'Nothing saved: get a word right to score.'
									: 'Nothing saved: that is faster than the board will believe.'}
							</span>
						{:else if outcome.before === null}
							<span class="small">Your first score on this board.</span>
						{:else if Math.round(outcome.wpm) > Math.round(outcome.before)}
							<span class="small">A new best, up from {mode.show(outcome.before)}.</span>
						{:else}
							<span class="small">Your best is {mode.show(outcome.before)}.</span>
						{/if}
						<button class="btn" data-kind="primary" type="button" onclick={ready} bind:this={again}>
							Play again
						</button>
					</div>
				{:else}
					<div class="typing">
						<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions (a press on the words puts the keyboard in the field, where a key already is) -->
						<div class="view" style:--lines={LINES} bind:this={view} onclick={() => field?.focus()}>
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
						<form class="entry" onsubmit={enter}>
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
								placeholder={phase === 'ready' ? 'Type here' : ''}
								bind:value={() => run.rest, typed}
								onpaste={(event) => event.preventDefault()}
								ondrop={(event) => event.preventDefault()}
								bind:this={field}
								{@attach focus}
							/>
							<button class="btn" type="button" onclick={ready}>Start over</button>
						</form>
					</div>
					<div class="time" aria-hidden="true">
						<i style:scale="{left} 1"></i>
					</div>
				{/if}
			</div>

			<ol class="runs" aria-label="Your last runs">
				{#each { length: SHOWN }, i (i)}
					{const last = $derived(recent[i])}
					<li class="mono" data-done={last !== undefined || undefined}>
						{last === undefined ? '·' : mode.show(last.value)}
					</li>
				{/each}
			</ol>

			{#if picked.mode !== 'words'}
				<details class="credits small muted">
					<summary>Text from atproto.com</summary>
					<p>
						Word for word from the docs and blog, without their links and formatting. © Bluesky
						Social PBC and contributors,
						<a href={LICENCE} target="_blank" rel="noopener noreferrer">CC BY 4.0</a>.
					</p>
					<ul>
						{#each SOURCES as source (source.path)}
							<li>{@render credit(source)}</li>
						{/each}
					</ul>
				</details>
			{/if}
		</section>

		<aside>
			<GameSide game="typing" mode={picked.mode} />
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

	.modes {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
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

	.entry {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: 8px;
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

	/* Whose words they are, folded away until someone asks. */
	.credits summary {
		width: fit-content;
		cursor: pointer;
	}

	.credits p {
		margin-top: 8px;
	}

	.credits ul {
		display: grid;
		gap: 4px;
		margin-top: 8px;
	}

	@media (max-width: 760px) {
		.game {
			grid-template-columns: minmax(0, 1fr);
			gap: 16px;
		}

		/* All four on one line, so that the words are no further down the screen than they need be. */
		.modes .btn {
			flex: 1 1 auto;
			padding-inline: 6px;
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

	/* Too narrow for that: two lines of two. */
	@media (max-width: 350px) {
		.modes .btn {
			flex-basis: 40%;
		}
	}
</style>
