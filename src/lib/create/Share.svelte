<!--
  The ways to share the tape on the music board in Create: a link, the
  site's own little player, which goes on playing it from room to room and
  in the Listening room, and a sound file. Three keys in a list, each with
  a line under its name, and what came of the last press said under them.

  Saving is not here. Save, on the bar, puts the tape on the group's shelf.

  The link to a saved tape is its address on the shelf, which says who it
  is by. A tape that is not saved, or was changed since, has no such
  address, so its link is the tape itself, written small into the address
  (./link.ts): whoever opens it gets the tape on their own board, to play
  and to change, and theirs is a copy. That link carries the notes and the
  settings and no name: anyone can write a link, so it cannot say who made
  a tape. The link is written out as the sheet opens, so that the key can
  copy it at the press: some browsers refuse to copy after a wait. A
  voice's take is too big for an address and is not on the shelf, so it
  stays behind either way.
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import type { Attachment } from 'svelte/attachments';
	import { kept } from '#lib/ui/kept.svelte.ts';
	import Glyph from './Glyph.svelte';
	import { groupShelf } from './group.svelte.ts';
	import { shelfHref } from './group.ts';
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
	const voices = $derived(tape.tracks.some((track) => track.kind === 'voice' && track.take));
	const empty = $derived(
		tape.tracks.every((track) => !track.notes.length && !track.sweeps?.length && !track.take)
	);

	let link = $state('');
	/** Whether this browser would not copy the link, so that it is shown to be copied by hand. */
	let byHand = $state(false);
	/** What happened to the last thing asked for, said under the keys. */
	let told = $state('');

	// The link is written out when the sheet opens, for the tape as it is then.
	$effect(() => {
		if (!open) return;
		told = '';
		link = '';
		byHand = false;
		let stale = false;
		untrack(() => {
			const stand = studio.visiting ? null : groupShelf.standing(studio.tape);
			if (stand?.is === 'up' && stand.same) {
				link = new URL(shelfHref(stand.id), location.href).href;
				return;
			}
			studio.link().then(
				(href) => !stale && (link = href),
				() => !stale && (told = 'This browser could not write the link.')
			);
		});
		return () => (stale = true);
	});

	async function copy() {
		try {
			await navigator.clipboard.writeText(link);
			told = voices ? 'Link copied. The voice stays in this browser.' : 'Link copied.';
		} catch {
			byHand = true;
			told = 'This browser would not copy it. Select the link and copy it by hand.';
		}
	}

	async function download() {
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
	class="card cr-dialog drop share"
	aria-labelledby={titleId}
	onclose={() => (open = false)}
	onclick={(event) => {
		if (event.target === event.currentTarget) open = false;
	}}
>
	{#if drawn.current}
		<header class="cr-dialog-head">
			<h2 id={titleId}>Share “{tape.name}”</h2>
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
		<div class="cr-dialog-body">
			<ul>
				<li>
					<button class="way" type="button" disabled={!link} onclick={copy}>
						<Glyph name="link" size={20} />
						<span>
							<strong>Copy link</strong>
							<span class="small muted">Opens this tape on someone’s board</span>
						</span>
					</button>
				</li>
				<li>
					<button class="way" type="button" disabled={empty || studio.drawing} onclick={listen}>
						<Glyph name="play" size={20} />
						<span>
							<strong>Play it around the site</strong>
							<span class="small muted">In the site’s player, from room to room</span>
						</span>
					</button>
				</li>
				<li>
					<button class="way" type="button" disabled={empty || studio.drawing} onclick={download}>
						<Glyph name="download" size={20} />
						<span>
							<strong>Download the sound</strong>
							<span class="small muted">A sound file of the loop, four times round</span>
						</span>
					</button>
				</li>
			</ul>
			{#if byHand}
				<input
					class="field mono link"
					type="text"
					readonly
					aria-label="The link to this tape"
					value={link}
					onfocus={(event) => event.currentTarget.select()}
				/>
			{/if}
			<p class="small told" aria-live="polite">{told}</p>
		</div>
	{/if}
</dialog>

<style>
	dialog.share {
		width: min(400px, calc(100vw - 32px));
	}

	.cr-dialog-body {
		gap: 10px;
	}

	ul {
		display: grid;
		gap: 8px;
		padding: 0;
		margin: 0;
		list-style: none;
	}

	.way {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: 12px;
		align-items: center;
		width: 100%;
		min-height: 56px;
		padding: 8px 12px;
		font: inherit;
		color: var(--text-primary);
		text-align: left;
		cursor: pointer;
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-medium);
		border-radius: var(--radius-control);
		transition:
			background var(--motion-quick) var(--ease-soft),
			border-color var(--motion-quick) var(--ease-soft);
	}

	@media (hover: hover) {
		.way:hover:not(:disabled) {
			background: var(--bg-secondary);
			border-color: var(--border-strong);
		}
	}

	.way:disabled {
		cursor: not-allowed;
		opacity: 0.45;
	}

	.way > span {
		display: grid;
		gap: 1px;
		min-width: 0;
	}

	.link {
		font-size: calc(0.8rem * var(--mono-scale));
		text-overflow: ellipsis;
		word-spacing: normal;
	}

	.told {
		margin: 0;
	}

	.told:empty {
		display: none;
	}

	@media (prefers-reduced-motion: reduce) {
		.way {
			transition: none;
		}
	}
</style>
