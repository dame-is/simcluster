<!--
  A member's own tapes on the music board in the Create room: the ones this
  browser has kept, the one changed last first. From here a tape is opened,
  copied to change without changing the one it came from, or removed, and a
  new one is started.

  These are kept in this browser and nowhere else (./shelf.ts), so the sheet
  says so: clearing the browser's data, or opening the site in another
  browser, shows none. The shelf the whole group shares is another thing,
  under the board (./GroupShelf.svelte), and a tape that is on it says so
  here.
-->
<script lang="ts">
	import type { Attachment } from 'svelte/attachments';
	import { timeAgo } from '#lib/data/text.ts';
	import { fades } from '#lib/ui/fades.ts';
	import { kept } from '#lib/ui/kept.svelte.ts';
	import Glyph from './Glyph.svelte';
	import { groupShelf } from './group.svelte.ts';
	import { MOST_TAPES } from './shelf.ts';
	import { studio } from './studio.svelte.ts';
	import { summary } from './tape.ts';

	let { open = $bindable(false) }: { open?: boolean } = $props();

	const titleId = $props.id();
	const drawn = kept(() => open || null);
	const modal: Attachment<HTMLDialogElement> = (node) => {
		if (open && !node.open) node.showModal();
		else if (!open && node.open) node.close();
	};

	/** The time the sheet was opened, which "3 h ago" is counted from. */
	let now = $state(0);
	$effect(() => {
		if (open) now = Date.now();
	});

	/** The member's own tapes on the group's shelf, by their ids there. */
	const up = $derived(new Set(groupShelf.tapes.filter(groupShelf.isMine).map((entry) => entry.id)));

	/** The tape that is about to be removed, asked about once. */
	let going = $state<string | null>(null);
	$effect(() => {
		if (!open) going = null;
	});

	function show(id: string) {
		studio.openTape(id);
		open = false;
	}

	function start() {
		studio.fresh();
		open = false;
	}

	function copy() {
		studio.copy();
		open = false;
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
			<div class="cr-row">
				<button class="btn" data-kind="primary" type="button" onclick={start}>
					<Glyph name="plus" /> New tape
				</button>
				<button class="btn" type="button" onclick={copy}>
					<Glyph name="copy" /> Copy the open one
				</button>
			</div>
			<ul>
				{#each studio.shelf.tapes as tape (tape.id)}
					{const here = $derived(tape.id === studio.tape.id && !studio.visiting)}
					<li class="card" data-here={here || undefined}>
						<div class="words">
							<strong>{tape.name}</strong>
							<span class="small muted">{summary(tape)}</span>
							<span class="mono when">
								{here ? 'On the board' : `Changed ${timeAgo(tape.changed, now)}`}
								{#if up.has(tape.shelved ?? '')}· On the group’s shelf{/if}
							</span>
						</div>
						<div class="ways">
							{#if going === tape.id}
								<button
									class="btn"
									data-size="small"
									type="button"
									onclick={() => {
										studio.removeTape(tape.id);
										going = null;
									}}
								>
									Yes, remove it
								</button>
								<button class="btn" data-size="small" type="button" onclick={() => (going = null)}>
									Keep it
								</button>
							{:else}
								{#if !here}
									<button class="btn" data-size="small" type="button" onclick={() => show(tape.id)}>
										Open
									</button>
								{/if}
								<button
									class="btn"
									data-kind="quiet"
									data-size="small"
									type="button"
									aria-label="Remove {tape.name} from your tapes"
									onclick={() => (going = tape.id)}
								>
									Remove
								</button>
							{/if}
						</div>
					</li>
				{:else}
					<li class="none small muted">No tapes yet.</li>
				{/each}
			</ul>
			<p class="small muted">
				These are kept in this browser, up to {MOST_TAPES} of them, and nowhere else. Another browser
				or a cleared one starts with none. To keep one beyond this browser, or to hand it to someone,
				put it on the group’s shelf or send it as a link: both are under Send.
			</p>
		</div>
	{/if}
</dialog>

<style>
	ul {
		display: grid;
		gap: 8px;
		padding: 0;
		margin: 0;
		list-style: none;
	}

	li.card {
		display: flex;
		flex-wrap: wrap;
		gap: 8px 12px;
		align-items: center;
		justify-content: space-between;
		padding: 10px 12px;
	}

	li[data-here] {
		border-color: var(--data-2);
		border-left-width: 5px;
	}

	.words {
		display: grid;
		gap: 2px;
		min-width: 0;
	}

	.words strong {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.when {
		font-size: calc(0.76rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	.ways {
		display: flex;
		gap: 6px;
	}

	p {
		max-width: 62ch;
	}
</style>
