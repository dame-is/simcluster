<!--
  Music's front page, in the Create room: the group's shelf, laid out as a
  gallery. Every tape a member has saved is a cassette (./Cassette.svelte)
  with who saved it under it and, where it says so, which tape it was made
  from.

  At its head is a small deck with the tape that is on the board: its
  reels, its name, and keys to play it here, to open the board, to start a
  new tape and to open the member's own tapes. Under it are the keys for
  looking through the shelf: a box to find a tape by its name or its maker,
  the order, whose tapes, and which instruments. What they leave is worked
  out in ./gallery.ts, and what was chosen is kept in ./gallery.svelte.ts,
  so that it is still so on the way back from the board. On a phone they
  are in a drawer that starts shut, as the deck's settings are on the
  board, so that the tapes are not a screen's length down the page; shut,
  it says what the order is and whether anything is left out.

  Under each cassette is a key that plays it where it stands: the tape goes
  onto the deck above, as a visit when it is someone else's, and its reels
  turn. Pressing the cassette itself opens it on the board
  (./Studio.svelte), which is a level down, at /create/music?board. The
  "…" beside a tape has Copy link and Report for anyone, and Delete for
  whoever saved it (src/lib/moderation/ModMenu.svelte).

  Saving is how a tape gets here, and Save is on the board's bar
  (./Deck.svelte). The tapes are records in the group's rooms space
  (./record.ts), read with the rest of the rooms, which the room waits for
  before it shows anything (src/lib/ui/RoomShell.svelte), so there are no
  bones here. When the order changes the cassettes go to their new places,
  and for someone who asks for less motion they are simply there.

  ./Music.svelte draws this when nothing in the address asks for the board.
-->
<script lang="ts">
	import './board.css';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { COLLECTIONS } from '#lib/atproto/config.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { count } from '#lib/data/text.ts';
	import type { ShelfTape } from '#lib/data/types.ts';
	import ModMenu from '#lib/moderation/ModMenu.svelte';
	import Byline from '#lib/ui/Byline.svelte';
	import { fold, moved } from '#lib/ui/motion.ts';
	import { display } from '#lib/ui/screen.svelte.ts';
	import Cassette from './Cassette.svelte';
	import { gallery } from './gallery.svelte.ts';
	import { isOrder, narrowed, ORDERS, tally, WITH } from './gallery.ts';
	import Glyph from './Glyph.svelte';
	import { groupShelf } from './group.svelte.ts';
	import { madeFrom, remixesOf, shelfHref } from './group.ts';
	import { BOARD_QUERY } from './pages.ts';
	import Reel from './Reel.svelte';
	import { studio } from './studio.svelte.ts';
	import { played, summary } from './tape.ts';

	/** `onshelf` opens the member's own tapes, which ./Music.svelte holds for both of its pages. */
	let { onshelf }: { onshelf: () => void } = $props();

	const id = $props.id();
	const board = `${resolve('/create/music')}${BOARD_QUERY}`;

	const tape = $derived(studio.tape);
	const all = $derived(groupShelf.tapes);
	const looking = $derived(gallery.looking);
	const makers = $derived(gallery.makers);
	const kinds = $derived(gallery.kinds);
	/** Worked out once for the whole shelf, not once a tape. */
	const here = $derived(groupShelf.here);
	/** Each tape that shows, with what it was made from and how many were made from it. */
	const cards = $derived(
		gallery.tapes.map((entry) => ({
			entry,
			from: madeFrom(entry, all),
			made: remixesOf(entry, all)
		}))
	);

	/** Whether the keys for looking through the shelf are out: always in a wide window, and on a phone once asked for. */
	let chosen = $state<boolean | null>(null);
	const sorting = $derived(!display.phone || (chosen ?? false));
	const order = $derived(ORDERS.find((one) => one.id === looking.order)?.name ?? '');

	/** Whether there is anything on the tape to hear. */
	const sounds = $derived(tape.tracks.some(played));
	/** What the deck's second line says: the board's word, or whose tape it is and the tape in short. */
	const line = $derived.by(() => {
		if (studio.said) return studio.said;
		const whose = !studio.visiting
			? 'Yours'
			: studio.guest
				? `${studio.guest.by}’s, from the shelf`
				: 'From a link';
		return `${whose} · ${summary(tape)}`;
	});

	/** Put a tape from the shelf on the deck: a member's own as theirs, anyone else's as a visit. */
	const load = (entry: ShelfTape) => studio.openShelf(entry, groupShelf.isMine(entry));

	/** Play a tape where it stands, or stop it if it is the one playing. */
	function play(entry: ShelfTape) {
		if (here === entry.id) return studio.playOrStop();
		load(entry);
		studio.start();
	}

	function open(entry: ShelfTape) {
		load(entry);
		void goto(board);
	}

	function fresh() {
		studio.fresh();
		void goto(board);
	}
</script>

<div class="cr-board" data-playing={studio.playing || undefined}>
	<section
		class="deck"
		aria-label="The tape on the board"
		style:--turn="{(240 / tape.bpm).toFixed(2)}s"
	>
		<i class="cr-screw tl"></i><i class="cr-screw tr"></i>
		<i class="cr-screw bl"></i><i class="cr-screw br"></i>

		<div class="window">
			<Reel side="from" turning={studio.playing} />
			<div class="lcd">
				<span class="cr-name mono">On the board</span>
				<a class="title" href={board} title="Open the board">{tape.name}</a>
				<p class="mono line" aria-live="polite">{line}</p>
			</div>
			<Reel side="to" turning={studio.playing} />
		</div>

		<div class="keys" role="group" aria-label="The tape on the board">
			<button
				class="cr-cap play"
				type="button"
				aria-pressed={studio.playing}
				disabled={!studio.ready || (!sounds && !studio.playing)}
				title={sounds || studio.playing ? 'Play the tape, or stop it' : 'Nothing on this tape yet'}
				onclick={() => studio.playOrStop()}
			>
				<Glyph name={studio.playing ? 'stop' : 'play'} />
				<span>{studio.playing ? 'Stop' : 'Play'}</span>
			</button>
			<a class="cr-cap" href={board}>Open the board <Glyph name="chevron" /></a>
			<span class="gap"></span>
			<button class="cr-cap" type="button" onclick={fresh}>
				<Glyph name="plus" /> New tape
			</button>
			<button class="cr-cap" type="button" aria-haspopup="dialog" onclick={onshelf}>
				<Glyph name="tape" /> Your tapes
			</button>
		</div>
	</section>

	<section class="shelf" aria-labelledby="{id}-head">
		<header class="head">
			<h2 id="{id}-head">The group’s shelf</h2>
			<span class="mono count" aria-live="polite">{tally(cards.length, all.length, looking)}</span>
			{#if narrowed(looking)}
				<button class="from small" type="button" onclick={() => gallery.clear()}>
					Show them all
				</button>
			{/if}
		</header>

		{#if all.length}
			<div class="tools" role="search" aria-label="Looking through the shelf">
				{#if display.phone}
					<button
						class="pull"
						type="button"
						aria-expanded={sorting}
						aria-controls="{id}-sets"
						data-open={sorting || undefined}
						onclick={() => (chosen = !sorting)}
					>
						<span class="turn"><Glyph name="chevron" size={14} /></span>
						<span class="cr-name mono">Find and sort</span>
						{#if !sorting}
							<span class="mono now">{order}{narrowed(looking) ? ', some left out' : ''}</span>
						{/if}
					</button>
				{/if}
				{#if sorting}
					{@render sets()}
				{/if}
			</div>
		{/if}

		{#snippet sets()}
			<div class="sets" id="{id}-sets" transition:fold>
				<label class="cr-set find">
					<span class="cr-name mono">Find</span>
					<input
						class="field"
						type="search"
						placeholder="A tape, or who made it"
						autocomplete="off"
						value={looking.find}
						oninput={(event) => gallery.set({ find: event.currentTarget.value })}
					/>
				</label>
				<label class="cr-set">
					<span class="cr-name mono">Order</span>
					<select
						class="field"
						value={looking.order}
						onchange={(event) => {
							const order = event.currentTarget.value;
							if (isOrder(order)) gallery.set({ order });
						}}
					>
						{#each ORDERS as order (order.id)}
							<option value={order.id}>{order.name}</option>
						{/each}
					</select>
				</label>
				{#if makers.length > 1}
					<label class="cr-set">
						<span class="cr-name mono">By</span>
						<select
							class="field"
							value={looking.by ?? ''}
							onchange={(event) => gallery.set({ by: event.currentTarget.value || null })}
						>
							<option value="">Everyone</option>
							{#each makers as maker (maker.id)}
								<option value={maker.id}>
									{maker.id === store.me?.id ? 'You' : maker.name} ({maker.tapes})
								</option>
							{/each}
						</select>
					</label>
				{/if}
				{#if kinds.length > 1}
					<div class="cr-set" role="group" aria-labelledby="{id}-with">
						<span class="cr-name mono" id="{id}-with">With</span>
						<span class="chips">
							{#each kinds as kind (kind)}
								<button
									class="cr-cap"
									type="button"
									aria-pressed={looking.with.includes(kind)}
									onclick={() => gallery.toggle(kind)}
								>
									<Glyph name={kind} />
									{WITH[kind]}
								</button>
							{/each}
						</span>
					</div>
				{/if}
			</div>
		{/snippet}

		{#if cards.length}
			<ul class="rows">
				{#each cards as { entry, from, made }, i (entry.id)}
					<li animate:moved={{ i }}>
						<Cassette
							tape={entry.tape}
							label="{entry.tape.name}, by {entry.by.name}"
							here={here === entry.id}
							onopen={() => open(entry)}
						/>
						<div class="under">
							<button
								class="cr-cap hear"
								type="button"
								aria-pressed={here === entry.id && studio.playing}
								aria-label="{here === entry.id && studio.playing ? 'Stop' : 'Play'} {entry.tape
									.name}, by {entry.by.name}"
								title={here === entry.id && studio.playing ? 'Stop' : 'Play it here'}
								onclick={() => play(entry)}
							>
								<Glyph name={here === entry.id && studio.playing ? 'stop' : 'play'} size={12} />
							</button>
							<span class="who"><Byline by={entry.by} at={entry.at} /></span>
							<ModMenu
								collection={COLLECTIONS.tape}
								id={entry.id}
								by={entry.by}
								what="this tape on the shelf"
								link={shelfHref(entry.id)}
								remove={groupShelf.isMine(entry) ? () => groupShelf.takeDown(entry.id) : undefined}
							/>
						</div>
						{#if from}
							<p class="small muted note">
								Made from
								<button class="from" type="button" onclick={() => open(from)}>
									“{from.tape.name}”
								</button>
								by {from.by.name}
							</p>
						{:else if entry.from}
							<p class="small muted note">Made from a tape that is not on the shelf now</p>
						{/if}
						{#if made}
							<p class="small muted note">{count(made, 'tape')} made from it</p>
						{/if}
					</li>
				{/each}
			</ul>
		{:else if all.length}
			<div class="none">
				<p class="muted">No tape on the shelf fits that.</p>
				<button class="cr-cap" type="button" onclick={() => gallery.clear()}>
					Show the whole shelf
				</button>
			</div>
		{:else}
			<div class="none">
				<p class="muted">
					Nothing on the shelf yet. Make a tape and press Save, and it is here for everyone in the
					group.
				</p>
				<a class="cr-cap" href={board}>Open the board <Glyph name="chevron" /></a>
			</div>
		{/if}
	</section>
</div>

<style>
	/* ── The deck at the head: the tape that is on the board ── */

	.deck {
		position: relative;
		container-type: inline-size;
		display: grid;
		gap: 10px;
		min-width: 0;
		padding: 18px 18px 10px;
		background: var(--plate);
		border: var(--edge) solid var(--plate-edge);
		border-radius: var(--radius-card);
	}

	.window {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		gap: 14px;
		align-items: center;
		padding: 10px 14px;
		background: var(--well);
		border: var(--edge) solid var(--well-edge);
		border-radius: var(--radius-control);
	}

	.lcd {
		display: grid;
		gap: 1px;
		min-width: 0;
	}

	.title {
		overflow: hidden;
		font-family: var(--font-display);
		font-size: 1.25rem;
		font-weight: 700;
		color: var(--text-primary);
		text-decoration: none;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	@media (hover: hover) {
		.title:hover {
			text-decoration: underline;
			text-underline-offset: 3px;
		}
	}

	.line {
		min-height: 1.4em;
		margin: 0;
		overflow: hidden;
		font-size: calc(0.8rem * var(--mono-scale));
		color: var(--text-secondary);
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.keys {
		display: flex;
		flex-wrap: wrap;
		gap: 8px 10px;
		align-items: center;
		min-width: 0;
	}

	.keys a,
	.none a {
		text-decoration: none;
	}

	.play {
		min-width: 96px;
	}

	.gap {
		flex: 1;
	}

	/* ── The shelf ── */

	.shelf {
		display: grid;
		gap: 12px;
		min-width: 0;
		padding-top: 6px;
	}

	.head {
		display: flex;
		flex-wrap: wrap;
		gap: 6px 10px;
		align-items: baseline;
	}

	.head h2 {
		font-size: 1.25rem;
	}

	.count {
		font-size: calc(0.8rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	/* The keys for looking through it, on a plate like the board's bar. */
	.tools {
		min-width: 0;
		padding: 10px 14px 8px;
		background: var(--plate);
		border: var(--edge) solid var(--plate-edge);
		border-radius: var(--radius-card);
	}

	.sets {
		display: flex;
		flex-wrap: wrap;
		gap: 10px 16px;
		/* From the top, so the names stand in a line: a cap is taller than a box by how far it stands up. */
		align-items: start;
		min-width: 0;
	}

	/* On a phone the keys are in a drawer, pulled out by its name, as the deck's settings are. */
	.pull {
		display: flex;
		gap: 6px;
		align-items: center;
		width: 100%;
		min-height: 40px;
		padding: 0;
		font: inherit;
		color: inherit;
		text-align: left;
		cursor: pointer;
		background: none;
		border: 0;
	}

	.pull .cr-name {
		color: var(--text-secondary);
	}

	.turn {
		display: grid;
		color: var(--text-tertiary);
		transition: rotate var(--motion-quick) var(--ease-soft);
	}

	.pull[data-open] .turn {
		rotate: 90deg;
	}

	.now {
		margin-left: auto;
		font-size: calc(0.78rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	.pull[data-open] + .sets {
		padding-top: 4px;
	}

	.find {
		flex: 1 1 14em;
		justify-items: stretch;
		max-width: 22em;
	}

	.find .field {
		width: 100%;
		min-height: 36px;
		padding-block: 4px;
	}

	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}

	.chips .cr-cap {
		font-size: 0.8rem;
	}

	.rows {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
		gap: 18px 14px;
		padding: 0;
		margin: 0;
		list-style: none;
	}

	.rows li {
		container-type: inline-size;
		display: grid;
		gap: 4px;
		align-content: start;
		min-width: 0;
	}

	.under {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		gap: 4px 8px;
		align-items: center;
		min-width: 0;
		padding-inline: 2px;
	}

	/*
	 * The key that plays a tape where it stands. It is a cap like the deck's, drawn small, so that
	 * the cassette over it is what the eye lands on and the key reads as that cassette's own.
	 */
	.hear {
		width: 28px;
		min-width: 28px;
		min-height: 28px;
		padding: 0;
	}

	.who {
		min-width: 0;
	}

	.note {
		padding-inline: 2px;
		margin: 0;
		overflow-wrap: anywhere;
	}

	.from {
		padding: 0;
		font: inherit;
		color: var(--text-primary);
		text-decoration: underline;
		text-underline-offset: 2px;
		cursor: pointer;
		background: none;
		border: 0;
	}

	.none {
		display: grid;
		gap: 10px;
		justify-items: center;
		padding: 22px 12px 18px;
		text-align: center;
		border: var(--edge) dashed var(--plate-edge);
		border-radius: var(--radius-card);
	}

	.none p {
		max-width: 48ch;
		margin: 0;
	}

	/* A narrow cassette has the name under its keys, not between them. */
	@container (width < 190px) {
		.under {
			grid-template-columns: 1fr auto;
		}

		.who {
			grid-row: 2;
			grid-column: 1 / -1;
		}
	}

	@container (max-width: 520px) {
		.window {
			--reel: 44px;

			gap: 8px;
			padding: 8px 10px;
		}

		.title {
			font-size: 1.05rem;
		}
	}

	@media (width <= 760px) {
		.deck {
			padding: 16px 12px 8px;
		}

		.tools {
			padding: 4px 10px;
		}

		.sets {
			padding-bottom: 6px;
		}

		.find {
			flex-basis: 100%;
			max-width: none;
		}

		.rows {
			grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
			gap: 16px 10px;
		}
	}

	@media (pointer: coarse) {
		.find .field {
			min-height: 44px;
		}

		/* Drawn a little larger for a finger, which has 40px to land on: out to the gaps round it, and no further. */
		.hear {
			width: 32px;
			min-width: 32px;
			min-height: 32px;
		}

		.hear::after {
			position: absolute;
			inset: -4px;
			content: '';
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.turn {
			transition: none;
		}
	}
</style>
