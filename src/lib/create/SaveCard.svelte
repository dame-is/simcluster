<!--
  The card Save brings up on the music board in Create, when saving is more
  than a press. Saving puts a tape on the group's shelf, so the first time a
  tape is saved the card shows it as a cassette, with its name to settle,
  and says who will be able to play it. Saying yes sends the cassette to the
  shelf (./Flight.svelte). After that Save changes the one on the shelf and
  no card comes up.

  The same card says why a tape cannot be saved as it stands, says when the
  member's server would not keep it, and, where the sign-in is what falls
  short, has the button that signs in again. It is a dialog and not a line
  on the deck because on a phone the deck is often off the screen when Save
  is pressed, on the dock.

  ./group.svelte.ts decides which of these it is and does the saving.
-->
<script lang="ts">
	import type { Attachment } from 'svelte/attachments';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { kept } from '#lib/ui/kept.svelte.ts';
	import Cassette from './Cassette.svelte';
	import Glyph from './Glyph.svelte';
	import { groupShelf } from './group.svelte.ts';
	import { studio } from './studio.svelte.ts';
	import { LIMITS } from './tape.ts';

	const uid = $props.id();
	const up = $derived(groupShelf.card);
	const shown = kept(() => up);
	const card = $derived(shown.current);
	const tape = $derived(studio.tape);
	let picture = $state<HTMLElement>();

	const modal: Attachment<HTMLDialogElement> = (node) => {
		if (up && !node.open) node.showModal();
		else if (!up && node.open) node.close();
	};

	const TITLES = {
		first: 'Save to the group’s shelf',
		short: 'Sign in again to save',
		cannot: 'Can’t save this yet',
		refused: 'Not saved'
	} as const;

	function save(event: SubmitEvent) {
		event.preventDefault();
		if (!tape.name.trim()) studio.set({ name: 'Untitled tape' }, false);
		const box = picture?.getBoundingClientRect();
		groupShelf.confirm(box ? { x: box.x, y: box.y, w: box.width, h: box.height } : null);
	}
</script>

<!-- A click on the backdrop closes it; Escape does the same for a keyboard. -->
<dialog
	{@attach modal}
	class="card cr-dialog drop save"
	aria-labelledby="{uid}-title"
	onclose={() => groupShelf.dismiss()}
	onclick={(event) => {
		if (event.target === event.currentTarget) groupShelf.dismiss();
	}}
>
	{#if card}
		<header class="cr-dialog-head">
			<h2 id="{uid}-title">{TITLES[card.is]}</h2>
			<button
				class="btn"
				data-kind="quiet"
				data-size="small"
				type="button"
				aria-label="Close"
				onclick={() => groupShelf.dismiss()}
			>
				<Glyph name="x" />
			</button>
		</header>
		{#if card.is === 'first'}
			<form class="cr-dialog-body" onsubmit={save}>
				<span class="picture" bind:this={picture}><Cassette {tape} /></span>
				<label class="name">
					<span class="mono cr-name">Name</span>
					<input
						class="field"
						type="text"
						maxlength={LIMITS.name}
						value={tape.name}
						onfocus={() => studio.mark()}
						oninput={(event) => studio.set({ name: event.currentTarget.value }, false)}
					/>
				</label>
				<p class="small muted">
					Everyone in the group can play it and make their own from it, and it says it is by you.
					{#if card.from}
						It says it was made from “{card.from.tape.name}” by {card.from.by.name}.
					{/if}
					{#if card.voices}A voice stays in this browser.{/if}
				</p>
				<div class="cr-row">
					<button class="btn" data-kind="primary" type="submit">
						<Glyph name="save" /> Save
					</button>
					<button class="btn" type="button" onclick={() => groupShelf.dismiss()}>Not now</button>
				</div>
			</form>
		{:else if card.is === 'short'}
			<div class="cr-dialog-body">
				<p>
					{#if card.refused}Your server would not keep the tape.{/if}
					Saving needs a permission your sign-in doesn’t have yet. Sign in again to grant it. You come
					back here, and the tape is still on the board.
				</p>
				<div class="cr-row">
					<button
						class="btn"
						data-kind="primary"
						type="button"
						disabled={account.busy}
						onclick={() => account.signInAgain()}
					>
						Sign in again
					</button>
					<button class="btn" type="button" onclick={() => groupShelf.dismiss()}>Not now</button>
				</div>
			</div>
		{:else}
			<div class="cr-dialog-body">
				<p>{card.words}</p>
				<div class="cr-row">
					<button class="btn" type="button" onclick={() => groupShelf.dismiss()}>OK</button>
				</div>
			</div>
		{/if}
	{/if}
</dialog>

<style>
	dialog.save {
		width: min(400px, calc(100vw - 32px));
	}

	.cr-dialog-body {
		gap: 12px;
	}

	/* The cassette, at the size it has on the shelf, so that it leaves for the shelf as it is. */
	.picture {
		display: block;
		width: min(220px, 100%);
		margin: 0 auto;
	}

	.name {
		display: grid;
		gap: 4px;
	}

	p {
		margin: 0;
	}
</style>
