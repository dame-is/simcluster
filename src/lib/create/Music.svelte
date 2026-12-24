<!--
  Music, in the Create room: its two pages, and what belongs to both. The
  front is the group's shelf, laid out as a gallery of cassettes
  (./Gallery.svelte). The board, a tape deck over a rack of instruments
  (./Studio.svelte), is a level down, at /create/music?board. ./pages.ts
  says which an address asks for.

  One tape is on the deck whichever page shows, so this component owns
  what outlasts a page: reading what the browser kept, stopping the tape
  on the way out of Music (and not on the way from the shelf to the board,
  so a tape started on one goes on playing on the other), giving way to
  the site's player, opening a tape that an address brings with it, the
  sheet of the member's own tapes, which both pages have a key for, and
  where the tape is, which it writes above both pages so that the reels
  and the line across a cassette can follow it without being drawn again.

  The tape and everything that changes it are in ./studio.svelte.ts.
  src/routes/create/music/+page.svelte puts this in the room.
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import { prefersReducedMotion } from 'svelte/motion';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { store } from '#lib/data/store.svelte.ts';
	import { player } from '#lib/listening/player.svelte.ts';
	import Gallery from './Gallery.svelte';
	import { BOARD_QUERY, brought, onBoard } from './pages.ts';
	import Shelf from './Shelf.svelte';
	import Studio from './Studio.svelte';
	import { studio } from './studio.svelte.ts';
	import { loopSteps } from './tape.ts';

	const board = $derived(onBoard(page.url.search));
	const boardHref = `${resolve('/create/music')}${BOARD_QUERY}`;

	const UNREAD = 'That link did not hold a tape this board could read.';

	let shelf = $state(false);
	let root = $state<HTMLElement>();

	// What the browser kept is read once, when Music is first drawn.
	$effect(() => untrack(() => studio.load()));

	// Leaving Music stops the tape: only what was handed to the site's player goes on.
	$effect(() => () => studio.stop());

	// One thing plays at a time. The tape quiets the site's player when it starts, and gives way when the player does.
	let playerWas = player.playing;
	$effect(() => {
		const now = player.playing;
		if (now && !playerWas) untrack(() => studio.stop());
		playerWas = now;
	});

	/*
	 * A tape that the address brings is put on the board, and then the address
	 * goes to the board's own: a reload would otherwise open a link again over
	 * whatever was made since. A tape on the group's shelf that this browser
	 * has not read yet may still be on its way, so one that is not there is
	 * only called gone once the rooms have been read through.
	 */
	$effect(() => {
		const come = brought(page.url.search);
		if (!come || !studio.ready) return;
		const entry = come.is === 'shelf' ? store.db.tapes.find((tape) => tape.id === come.id) : null;
		if (come.is === 'shelf' && !entry && !store.settled) return;
		const settle = () => void goto(boardHref, { replace: true, reset: false });
		untrack(() => {
			if (come.is === 'link') {
				void studio.openLink(come.text).then((opened) => {
					if (!opened) studio.say(UNREAD);
					settle();
				});
				return;
			}
			if (entry) studio.openShelf(entry, entry.by.id === store.me?.id);
			else studio.say(come.is === 'shelf' ? 'That tape is not on the group’s shelf now.' : UNREAD);
			settle();
		});
	});

	/*
	 * Where the tape is, from 0 to 1, written above both pages for the reels,
	 * the strips and the cassette that is playing. For someone who asks for
	 * less motion it moves a step at a time, with the lit square, and not on
	 * every frame.
	 */
	$effect(() => {
		const node = root;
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
</script>

<div class="music" bind:this={root}>
	{#if board}
		<Studio onshelf={() => (shelf = true)} />
	{:else}
		<Gallery onshelf={() => (shelf = true)} />
	{/if}
</div>

<Shelf bind:open={shelf} onopened={() => board || void goto(boardHref)} />

<style>
	.music {
		min-width: 0;
	}
</style>
