<!--
  A member's own tapes, on the music board in Create: a sheet of cassettes
  (./Cassette.svelte). Pressing one opens it on the board. Under each is a
  word on how it is kept (saved, changed since it was saved, or not saved)
  and a "…" for the rest: a copy, a link, going back to the saved one, and
  deleting (./TapeMenu.svelte).

  They are the tapes this browser holds and the ones the member has saved
  to the group's shelf from anywhere (`mine` in ./group.svelte.ts, from
  `yours` in ./group.ts), so the sheet is the same wherever they sign in
  but for what was never saved. Saving is not done here: Save is on the
  bar, for the tape on the board.

  ./Music.svelte holds the sheet for both of Music's pages, and `onopened`
  tells it that a tape was put on the board, so that from the shelf the
  page can go there.
-->
<script lang="ts">
	import type { Attachment } from 'svelte/attachments';
	import { fades } from '#lib/ui/fades.ts';
	import { kept } from '#lib/ui/kept.svelte.ts';
	import Cassette from './Cassette.svelte';
	import Glyph from './Glyph.svelte';
	import { groupShelf } from './group.svelte.ts';
	import { KEPT_SAID, type Mine } from './group.ts';
	import { studio } from './studio.svelte.ts';
	import TapeMenu from './TapeMenu.svelte';

	let { open = $bindable(false), onopened }: { open?: boolean; onopened?: () => void } = $props();

	const titleId = $props.id();
	const drawn = kept(() => open || null);
	const modal: Attachment<HTMLDialogElement> = (node) => {
		if (open && !node.open) node.showModal();
		else if (!open && node.open) node.close();
	};

	const mine = $derived(groupShelf.mine);
	const unsaved = $derived(mine.some((one) => one.kept !== 'saved'));
	const here = (one: Mine) => one.local && !studio.visiting && one.tape.id === studio.tape.id;

	function show(one: Mine) {
		if (one.local) studio.openTape(one.tape.id);
		else if (one.entry) studio.openShelf(one.entry, true);
		open = false;
		onopened?.();
	}

	function start() {
		studio.fresh();
		open = false;
		onopened?.();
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
			<h2 id={titleId}>Your tapes</h2>
			<span class="gap"></span>
			<button class="btn" data-size="small" type="button" onclick={start}>
				<Glyph name="plus" /> New tape
			</button>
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
			{#if mine.length}
				<ul>
					{#each mine as one (one.local ? one.tape.id : one.entry?.id)}
						<li>
							<Cassette tape={one.tape} here={here(one)} onopen={() => show(one)} />
							<div class="under">
								<span class="small kept" data-kept={one.kept}>
									{#if one.kept === 'saved'}<Glyph name="check" size={14} />{:else}<i></i>{/if}
									{KEPT_SAID[one.kept]}
								</span>
								<TapeMenu {one} ondone={() => (open = false)} />
							</div>
						</li>
					{/each}
				</ul>
				{#if unsaved}
					<p class="small muted">What is not saved is in this browser only.</p>
				{/if}
			{:else}
				<p class="none muted">
					No tapes of yours yet. Change the one on the board, or start a new one.
				</p>
			{/if}
		</div>
	{/if}
</dialog>

<style>
	.gap {
		flex: 1;
	}

	.cr-dialog-body {
		gap: 12px;
	}

	ul {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(148px, 1fr));
		gap: 14px 10px;
		padding: 0;
		margin: 0;
		list-style: none;
	}

	li {
		display: grid;
		gap: 2px;
		align-content: start;
		min-width: 0;
		/* A small cassette: a lower window and smaller reels than on the group's shelf. */
		--lanes: 34px;
		--hub: 16px;
	}

	.under {
		display: flex;
		gap: 8px;
		align-items: center;
		justify-content: space-between;
		min-width: 0;
		min-height: 34px;
	}

	.kept {
		display: inline-flex;
		gap: 5px;
		align-items: center;
		min-width: 0;
		color: var(--text-tertiary);
		white-space: nowrap;
	}

	/* What is not on the shelf as it is here wears the board's ink, so it is the one that is seen. */
	.kept:not([data-kept='saved']) {
		color: var(--text-primary);
	}

	.kept i {
		flex: none;
		width: 8px;
		height: 8px;
		background: var(--ink);
		border-radius: 50%;
	}

	p {
		margin: 0;
	}

	.none {
		padding: 18px 12px;
		text-align: center;
		border: var(--edge) dashed var(--border-medium);
		border-radius: var(--radius-card);
	}
</style>
