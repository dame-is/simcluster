<!--
  The ways to send a tape somewhere, from the music board in the Create room: to
  the group's shelf, as a link that holds the whole tape, as a sound file,
  or to the site's own little player, which goes on playing it from room to
  room and in the Listening room.

  The shelf is under the board (./GroupShelf.svelte), for everyone in the
  group, and a tape on it says who put it up. This sheet says where the open
  tape stands with it and puts it up or changes the one there
  (./group.svelte.ts).

  A link is the tape itself, written small into its address (./link.ts), so
  it needs nowhere to be kept: whoever opens it gets the tape on their own
  board, to play and to change, and theirs is a copy. It carries the notes
  and the settings and no name: anyone can write a link, so a link cannot
  say who made a tape. A voice's take is too big for an address and stays
  behind.
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import type { Attachment } from 'svelte/attachments';
	import { fades } from '#lib/ui/fades.ts';
	import { kept } from '#lib/ui/kept.svelte.ts';
	import Glyph from './Glyph.svelte';
	import { groupShelf } from './group.svelte.ts';
	import { fileName } from './render.ts';
	import { studio } from './studio.svelte.ts';

	let { open = $bindable(false) }: { open?: boolean } = $props();

	const titleId = $props.id();
	const drawn = kept(() => open || null);
	const modal: Attachment<HTMLDialogElement> = (node) => {
		if (open && !node.open) node.showModal();
		else if (!open && node.open) node.close();
	};

	const tape = $derived(studio.tape);
	const voices = $derived(tape.tracks.filter((track) => track.kind === 'voice' && track.take));
	const empty = $derived(
		tape.tracks.every((track) => !track.notes.length && !track.sweeps?.length && !track.take)
	);

	let link = $state('');
	/** What happened to the last thing asked for, said under the caps. */
	let told = $state('');

	// The link is written out when the sheet opens, for the tape as it is then: putting it on the shelf from here is not a reason to write it again.
	$effect(() => {
		if (!open) return;
		told = '';
		link = '';
		let stale = false;
		untrack(() => studio.link()).then(
			(href) => !stale && (link = href),
			() => !stale && (told = 'This browser could not write the link.')
		);
		return () => (stale = true);
	});

	const standing = $derived(groupShelf.standing);

	function shelve() {
		told = groupShelf.put().words;
	}

	// A tape the member's server would not keep comes back off the shelf a moment after it was put up.
	$effect(() => {
		if (groupShelf.refusal) told = groupShelf.refusal;
	});

	async function copy() {
		try {
			await navigator.clipboard.writeText(link);
			told = 'The link is copied. Paste it in a room’s chat, or anywhere else.';
		} catch {
			told = 'This browser would not copy it. Select the link above and copy it by hand.';
		}
	}

	async function save() {
		told = 'Drawing the sound file.';
		try {
			const file = await studio.file();
			const url = URL.createObjectURL(file);
			const a = document.createElement('a');
			a.href = url;
			a.download = fileName(tape);
			a.click();
			setTimeout(() => URL.revokeObjectURL(url), 30_000);
			told = 'The sound file is with your downloads.';
		} catch {
			told = 'This browser could not draw the sound file.';
		}
	}

	async function listen() {
		told = 'Drawing the sound for the player.';
		try {
			await studio.toPlayer();
			open = false;
		} catch {
			told = 'This browser could not draw the sound for the player.';
		}
	}
</script>

<!-- A click on the backdrop closes it; Escape does the same for a keyboard. -->
<dialog
	{@attach modal}
	class="card cr-dialog drop"
	aria-labelledby={titleId}
	onclose={() => (open = false)}
	onclick={(event) => {
		if (event.target === event.currentTarget) open = false;
	}}
>
	{#if drawn.current}
		<header class="cr-dialog-head">
			<h2 id={titleId}>Send “{tape.name}”</h2>
			<button
				class="btn"
				data-kind="quiet"
				data-size="small"
				type="button"
				aria-label="Close"
				onclick={() => (open = false)}
			>
				<Glyph name="x" />
			</button>
		</header>
		<div class="cr-dialog-body" {@attach fades}>
			<section>
				<h3>To the group’s shelf</h3>
				<p class="small muted">
					{standing.words}
					{#if standing.act === 'put'}
						On the shelf, under the board, everyone in the group can play it, keep a copy of it and
						make something from it, and it says it is by you.
						{#if voices.length}
							A voice’s take stays in this browser: the tape goes up without it.
						{/if}
					{/if}
				</p>
				{#if standing.act}
					<div class="cr-row">
						<button class="btn" data-kind="primary" type="button" onclick={shelve}>
							<Glyph name="shelf" />
							{standing.act === 'change' ? 'Change the one on the shelf' : 'Put it on the shelf'}
						</button>
					</div>
				{/if}
			</section>
			<section>
				<h3>As a link</h3>
				<p class="small muted">
					The whole tape is written into the link, so it is kept nowhere but in the link itself.
					Whoever opens it gets the tape on their own board, to play, to change and to send on.
					{#if voices.length}
						A voice’s take is too big for a link and stays in this browser.
					{/if}
				</p>
				<input
					class="field mono link"
					type="text"
					readonly
					aria-label="The link to this tape"
					value={link || 'Writing the link'}
					onfocus={(event) => event.currentTarget.select()}
				/>
				<div class="cr-row">
					<button class="btn" type="button" disabled={!link} onclick={copy}>
						<Glyph name="copy" /> Copy the link
					</button>
					{#if link}
						<span class="mono size">{link.length.toLocaleString()} characters</span>
					{/if}
				</div>
			</section>
			<section>
				<h3>As sound</h3>
				<p class="small muted">
					The tape going round four times, drawn in this browser. The player keeps it for as long as
					this tab is open.
				</p>
				<div class="cr-row">
					<button class="btn" type="button" disabled={empty || studio.drawing} onclick={listen}>
						<Glyph name="play" /> Play it in the site’s player
					</button>
					<button class="btn" type="button" disabled={empty || studio.drawing} onclick={save}>
						Save a sound file
					</button>
				</div>
			</section>
			<p class="small told" aria-live="polite">{told}</p>
		</div>
	{/if}
</dialog>

<style>
	section {
		display: grid;
		gap: 8px;
	}

	.link {
		font-size: calc(0.8rem * var(--mono-scale));
		text-overflow: ellipsis;
		word-spacing: normal;
	}

	.size {
		font-size: calc(0.78rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	.told {
		min-height: 1.4em;
		margin: 0;
	}

	p {
		max-width: 62ch;
	}
</style>
