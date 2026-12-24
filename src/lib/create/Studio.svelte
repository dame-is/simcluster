<!--
  The music board in the Create room: a tape deck at the head, and under it a rack
  of modules, one for each track of the tape. A module is a drum machine, a
  synth, strings, a theremin, pads or a voice, and folds down to a strip
  that still shows what it plays. Everything on it is the room's ink and the
  palette's four, on the room's paper.

  This component lays the board out and owns what belongs to the whole of
  it: reading what the browser kept, opening a tape that came in a link or
  from the group's shelf, the keys on the computer's keyboard, the two
  sheets (the member's own tapes, and sending a tape), and where the tape
  is, which it writes onto the board so that the reels and each strip's line
  can follow it without being drawn again. Under the rack is the group's
  shelf (./GroupShelf.svelte), which a member's tapes go on from the sheet
  of their own (./Shelf.svelte).

  The tape and everything that changes it are in ./studio.svelte.ts, the
  sound in ./sounds.ts, and the look the parts share in ./board.css.
  src/routes/create/music/+page.svelte puts this in the room.
-->
<script lang="ts">
	import './board.css';
	import { untrack } from 'svelte';
	import { prefersReducedMotion } from 'svelte/motion';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { store } from '#lib/data/store.svelte.ts';
	import { keys } from '#lib/keys/keys.svelte.ts';
	import { player } from '#lib/listening/player.svelte.ts';
	import { fold } from '#lib/ui/motion.ts';
	import AddRow from './AddRow.svelte';
	import Deck from './Deck.svelte';
	import { shelfIn } from './group.ts';
	import GroupShelf from './GroupShelf.svelte';
	import { tapeIn } from './link.ts';
	import Module from './Module.svelte';
	import Send from './Send.svelte';
	import Shelf from './Shelf.svelte';
	import { studio } from './studio.svelte.ts';
	import { loopSteps } from './tape.ts';

	const tape = $derived(studio.tape);

	let shelf = $state(false);
	let send = $state(false);
	let board = $state<HTMLElement>();

	// What the browser kept is read once, when the board is first drawn.
	$effect(() => untrack(() => studio.load()));

	// Leaving the room stops the tape: only what was handed to the site's player goes on.
	$effect(() => () => studio.stop());

	// One thing plays at a time. The board quiets the site's player when it starts, and gives way when the player does.
	let playerWas = player.playing;
	$effect(() => {
		const now = player.playing;
		if (now && !playerWas) untrack(() => studio.stop());
		playerWas = now;
	});

	/*
	 * A tape in the address (?tape=…) is put on the board, and then the address
	 * goes back to the room's own: a reload would otherwise open the link again
	 * over whatever was made since.
	 */
	$effect(() => {
		const text = tapeIn(page.url.search);
		if (!text || !studio.ready) return;
		untrack(() => {
			void studio.openLink(text).then((opened) => {
				if (!opened) studio.say('That link did not hold a tape this board could read.');
				void goto(resolve('/create/music'), { replace: true, reset: false });
			});
		});
	});

	/*
	 * A tape on the group's shelf in the address (?shelf=…) is opened the same
	 * way. One this browser has not read yet may still be on its way, so a tape
	 * that is not there is only called gone once the rooms have been read
	 * through.
	 */
	$effect(() => {
		const id = shelfIn(page.url.search);
		if (!id || !studio.ready) return;
		const entry = store.db.tapes.find((tape) => tape.id === id);
		if (!entry && !store.settled) return;
		untrack(() => {
			if (entry) studio.openShelf(entry, entry.by.id === store.me?.id);
			else studio.say('That tape is not on the group’s shelf now.');
			void goto(resolve('/create/music'), { replace: true, reset: false });
		});
	});

	/** Bring the deck into view, for a tape opened from the shelf below it. */
	function toDeck() {
		board?.scrollIntoView({
			block: 'start',
			behavior: prefersReducedMotion.current ? 'auto' : 'smooth'
		});
	}

	/*
	 * Where the tape is, from 0 to 1, written onto the board for the reels and
	 * the strips. For someone who asks for less motion it moves a step at a
	 * time, with the lit square, and not on every frame.
	 */
	$effect(() => {
		const node = board;
		if (!node) return;
		const still = prefersReducedMotion.current;
		let last = '';
		return studio.watch((frame) => {
			let through = frame.through ?? 0;
			if (still) {
				const steps = loopSteps(studio.tape);
				through = Math.floor(through * steps) / steps;
			}
			const next = through.toFixed(4);
			if (next !== last) node.style.setProperty('--through', (last = next));
		});
	});

	/* ── The computer's keyboard ── */

	$effect(() => keys.claim('music'));

	/** A box being typed in, where a letter is a letter. */
	function typing(target: EventTarget | null): boolean {
		if (!(target instanceof HTMLElement)) return false;
		if (target.isContentEditable || target instanceof HTMLTextAreaElement) return true;
		if (target instanceof HTMLSelectElement) return true;
		if (!(target instanceof HTMLInputElement)) return false;
		return !/^(button|checkbox|color|file|image|radio|range|reset|submit)$/.test(target.type);
	}

	/** The figures that are down, and what letting each go does. */
	const fingers = new Map<string, (() => void) | void>();

	/**
	 * Whether someone is getting about the board with Tab. A browser's own
	 * sign of that (:focus-visible) turns on at any key, a figure played
	 * included, so the board keeps its own: Tab turns it on, and a press with
	 * a mouse or a finger turns it off.
	 */
	let tabbing = false;

	function keydown(event: KeyboardEvent) {
		if (event.key === 'Tab') tabbing = true;
		if (event.defaultPrevented || event.isComposing) return;
		if (document.querySelector('dialog:modal')) return;
		const key = event.key.toLowerCase();
		const mod = event.metaKey || event.ctrlKey;

		// Saving is the tape's wherever the keyboard is, the box for its name included: a browser would otherwise offer to save the page.
		if (mod && !event.altKey && !event.shiftKey && key === 's') {
			event.preventDefault();
			if (!event.repeat) studio.save();
			return;
		}
		if (typing(event.target)) return;

		if (mod && !event.altKey && !event.shiftKey && key === 'z') {
			event.preventDefault();
			studio.undo();
			return;
		}
		if (mod || event.altKey) return;

		if (key === ' ') {
			/*
			 * Space plays the tape, as it does on any tape machine, except where
			 * someone is getting about with Tab and it presses what has the focus.
			 * A cap that was pressed with a mouse still has the focus, and there
			 * Space is the tape's. The theremin's pad always keeps its Space.
			 */
			const held = event.target instanceof Element ? event.target.closest(PRESSED) : null;
			if (held && (tabbing || held.matches('[data-keeps-space]'))) return;
			event.preventDefault();
			spaceTaken = true;
			if (!event.repeat) studio.playOrStop();
			return;
		}

		// Single letters and figures are the site's to turn off (Settings, Keyboard).
		if (!keys.letters || event.shiftKey) return;
		if (key === 'r') {
			event.preventDefault();
			if (!event.repeat) studio.record();
		} else if (/^[0-9]$/.test(key)) {
			event.preventDefault();
			if (event.repeat || fingers.has(key)) return;
			fingers.set(key, studio.finger((Number(key) + 9) % 10));
		}
	}

	const PRESSED = 'button, a, summary, select, [role="radio"], [data-keeps-space]';
	/** Whether the Space that is down played the tape: a button under it is then not pressed as the key comes up. */
	let spaceTaken = false;

	function keyup(event: KeyboardEvent) {
		const key = event.key.toLowerCase();
		if (key === ' ' && spaceTaken) {
			spaceTaken = false;
			event.preventDefault();
		}
		fingers.get(key)?.();
		fingers.delete(key);
	}

	/** The window lost the keyboard with keys still down: they are let go. */
	function letGo() {
		for (const release of fingers.values()) release?.();
		fingers.clear();
	}

	const figures = $derived(keys.showHints && keys.letters);
</script>

<svelte:window
	onkeydown={keydown}
	onkeyup={keyup}
	onblur={letGo}
	onpointerdowncapture={() => (tabbing = false)}
/>

<div
	class="cr-board"
	bind:this={board}
	data-playing={studio.playing || undefined}
	data-figures={figures || undefined}
	style:--bars={tape.bars}
>
	{#if studio.visiting}
		<aside class="visit card" transition:fold>
			{#if studio.guest?.mine}
				<p>
					<strong>This is your tape, from the group’s shelf.</strong>
					This browser has no copy of it as it is there. Keep it, or change anything, and it is with your
					tapes here, and what you change can go back up in its place.
				</p>
			{:else if studio.guest}
				<p>
					<strong>This is {studio.guest.by}’s tape, from the group’s shelf.</strong>
					It is not with your tapes yet. Play it, and keep it if you want it: changing anything keeps
					it too. Yours is a copy, and theirs stays as it was.
				</p>
			{:else}
				<p>
					<strong>This tape came in a link.</strong>
					It is not with your tapes yet. Play it, and keep it if you want it: changing anything keeps
					it too. Yours is a copy, and the one that was sent stays as it was.
				</p>
			{/if}
			<div class="cr-row">
				<button class="btn" data-kind="primary" type="button" onclick={() => studio.keep()}>
					Keep it
				</button>
				<button class="btn" type="button" onclick={() => studio.putAway()}>Put it away</button>
			</div>
		</aside>
	{/if}

	<Deck onshelf={() => (shelf = true)} onsend={() => (send = true)} />

	<section class="rack" aria-labelledby="cr-rack">
		<header class="rack-head">
			<h2 id="cr-rack">Modules</h2>
			<span class="mono count">{tape.tracks.length} of 8</span>
			<span class="gap"></span>
			{#if tape.tracks.length}
				<button
					class="btn"
					data-kind="quiet"
					data-size="small"
					type="button"
					onclick={() => (studio.unfolded.length ? studio.foldAll() : studio.unfoldAll())}
				>
					{studio.unfolded.length ? 'Fold them all' : 'Unfold them all'}
				</button>
			{/if}
		</header>
		{#each tape.tracks as track (track.id)}
			<div class="slot" transition:fold><Module {track} /></div>
		{:else}
			<p class="none muted">The rack is empty. Add a module below to start a tape.</p>
		{/each}
	</section>

	<AddRow />
	<GroupShelf onopened={toDeck} onmine={() => (shelf = true)} />

	{#if figures}
		<p class="keys small muted">
			<kbd class="mono">Space</kbd> plays the tape and stops it, <kbd class="mono">R</kbd> records,
			and <kbd class="mono">1</kbd> to <kbd class="mono">0</kbd> play the module whose light is on.
		</p>
	{/if}
</div>

<Shelf bind:open={shelf} />
<Send bind:open={send} ontapes={() => ((send = false), (shelf = true))} />

<style>
	.visit {
		display: grid;
		gap: 10px;
		padding: 12px 14px;
		border-color: var(--data-2);
		border-left-width: 6px;
	}

	.visit p {
		max-width: 70ch;
		margin: 0;
	}

	.rack {
		display: grid;
		gap: 8px;
		min-width: 0;
	}

	.rack-head {
		display: flex;
		gap: 10px;
		align-items: baseline;
		min-height: 32px;
	}

	.rack-head h2 {
		font-size: 1.1rem;
	}

	.count {
		font-size: calc(0.8rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	.gap {
		flex: 1;
	}

	.slot {
		min-width: 0;
	}

	.none {
		padding: 18px 12px;
		margin: 0;
		text-align: center;
		border: var(--edge) dashed var(--plate-edge);
		border-radius: var(--radius-card);
	}

	.keys {
		margin: 0;
	}

	kbd {
		padding: 1px 5px;
		font-size: calc(0.78rem * var(--mono-scale));
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-medium);
		border-radius: var(--radius-control);
	}
</style>
