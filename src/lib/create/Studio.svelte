<!--
  The music board in the Create room: a tape deck at the head, and under it a rack
  of modules, one for each track of the tape. A module is a drum machine, a
  synth, strings, a theremin or pads (or a voice, on a tape that already has
  one: the board no longer offers it), and folds down to a strip that still
  shows what it plays. Everything on it is the room's ink and the palette's
  four, on the room's paper.

  This component lays the board out and owns what belongs to it alone: the
  keys on the computer's keyboard, the sheet for sharing a tape, the card
  that Save brings up and the tape that flies from it to the Shelf key on
  the bar. The board is the second of Music's two pages, a level down from
  the group's shelf (./Gallery.svelte), which is where Save puts a tape.
  ./Music.svelte chooses between the two and owns what they share: reading
  what the browser kept, a tape that came in a link or from the shelf, the
  member's own tapes, and where the tape is.

  The tape and everything that changes it are in ./studio.svelte.ts, the
  sound in ./sounds.ts, and the look the parts share in ./board.css.
-->
<script lang="ts">
	import './board.css';
	import { keys } from '#lib/keys/keys.svelte.ts';
	import { fold } from '#lib/ui/motion.ts';
	import AddRow from './AddRow.svelte';
	import Deck from './Deck.svelte';
	import Flight from './Flight.svelte';
	import { groupShelf } from './group.svelte.ts';
	import Module from './Module.svelte';
	import SaveCard from './SaveCard.svelte';
	import Share from './Share.svelte';
	import { studio } from './studio.svelte.ts';

	/** `onshelf` opens the member's own tapes, which ./Music.svelte holds for both of its pages. */
	let { onshelf }: { onshelf: () => void } = $props();

	const tape = $derived(studio.tape);

	let share = $state(false);

	// Leaving the board puts the save card away, so that it is not waiting on the way back in.
	$effect(() => () => groupShelf.dismiss());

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
			if (!event.repeat) groupShelf.save();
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
	data-playing={studio.playing || undefined}
	data-figures={figures || undefined}
	style:--bars={tape.bars}
>
	{#if studio.visiting}
		<aside class="visit card" transition:fold>
			<p>
				{#if studio.guest}
					<strong>{studio.guest.by}’s tape, from the group’s shelf.</strong>
					Change anything and it is yours, made from theirs.
				{:else}
					<strong>A tape from a link.</strong>
					Save it to keep it, or change anything and it is yours.
				{/if}
			</p>
			<button class="btn" data-size="small" type="button" onclick={() => studio.putAway()}>
				Put it away
			</button>
		</aside>
	{/if}

	<Deck {onshelf} onshare={() => (share = true)} />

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
	<Flight />

	{#if figures}
		<p class="keys small muted">
			<kbd class="mono">Space</kbd> plays the tape and stops it, <kbd class="mono">R</kbd> records,
			and <kbd class="mono">1</kbd> to <kbd class="mono">0</kbd> play the module whose light is on.
		</p>
	{/if}
</div>

<Share bind:open={share} />
<SaveCard />

<style>
	.visit {
		display: flex;
		flex-wrap: wrap;
		gap: 8px 14px;
		align-items: center;
		justify-content: space-between;
		padding: 10px 14px;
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
