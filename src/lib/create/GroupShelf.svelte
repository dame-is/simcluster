<!--
  The group's shelf, under the music board in Create: every tape a member
  has saved, each drawn as a cassette (./Cassette.svelte) with who saved it
  under it and, where it says so, which tape it was made from. Pressing one
  opens it on the board: a member's own as theirs, and anyone else's as a
  visit, which becomes a tape of their own when they change it.

  Saving is how a tape gets here, and Save is on the bar (./Deck.svelte). A
  tape saved for the first time flies to its place (./Flight.svelte), which
  is kept empty until it arrives, and then it lands with a small bounce.
  For someone who asks for less motion it is simply there, with a ring
  round it for a moment.

  The "…" beside a tape has Copy link and Report for anyone, and Delete for
  whoever saved it (src/lib/moderation/ModMenu.svelte).

  ./group.ts decides where a tape stands with the shelf, ./group.svelte.ts
  writes it, and the tapes are records in the group's rooms space
  (./record.ts). The shelf is read with the rest of the rooms, which the
  room waits for before it shows anything (src/lib/ui/RoomShell.svelte), so
  there are no bones here.
-->
<script lang="ts">
	import { COLLECTIONS } from '#lib/atproto/config.ts';
	import { count } from '#lib/data/text.ts';
	import type { ShelfTape } from '#lib/data/types.ts';
	import ModMenu from '#lib/moderation/ModMenu.svelte';
	import Byline from '#lib/ui/Byline.svelte';
	import Cassette from './Cassette.svelte';
	import { groupShelf } from './group.svelte.ts';
	import { madeFrom, remixesOf, shelfHref } from './group.ts';
	import { studio } from './studio.svelte.ts';

	/** `onopened` is called once a tape from the shelf is on the board, so the page can go up to it. */
	let { onopened }: { onopened?: () => void } = $props();

	const headId = $props.id();
	const tapes = $derived(groupShelf.tapes);
	/** Worked out once for the whole shelf, not once a tape. */
	const here = $derived(groupShelf.here);

	function open(entry: ShelfTape) {
		studio.openShelf(entry, groupShelf.isMine(entry));
		onopened?.();
	}
</script>

<section class="shelf" aria-labelledby={headId}>
	<header class="head">
		<h2 id={headId}>The group’s shelf</h2>
		<span class="mono count">{count(tapes.length, 'tape')}</span>
	</header>
	<p class="small muted about">
		Every tape a member has saved. Press one to play it. Change it and save, and yours goes beside
		it, made from theirs.
	</p>

	{#if tapes.length}
		<ul class="rows">
			{#each tapes as entry (entry.id)}
				{const from = $derived(madeFrom(entry, tapes))}
				{const made = $derived(remixesOf(entry, tapes))}
				<li
					data-shelf-tape={entry.id}
					data-flying={groupShelf.flight?.id === entry.id || undefined}
					data-landed={groupShelf.landed === entry.id || undefined}
				>
					<Cassette
						tape={entry.tape}
						label="{entry.tape.name}, by {entry.by.name}"
						here={here === entry.id}
						onopen={() => open(entry)}
					/>
					<div class="under">
						<Byline by={entry.by} at={entry.at} />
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
						<p class="small muted line">
							Made from
							<button class="from" type="button" onclick={() => open(from)}>
								“{from.tape.name}”
							</button>
							by {from.by.name}
						</p>
					{:else if entry.from}
						<p class="small muted line">Made from a tape that is not on the shelf now</p>
					{/if}
					{#if made}
						<p class="small muted line">{count(made, 'tape')} made from it</p>
					{/if}
				</li>
			{/each}
		</ul>
	{:else}
		<p class="none muted">
			Nothing on the shelf yet. Press Save, and the first tape is here for everyone in the group.
		</p>
	{/if}
</section>

<style>
	.shelf {
		display: grid;
		gap: 10px;
		min-width: 0;
		padding-top: 14px;
		margin-top: 6px;
		border-top: var(--edge) solid var(--plate-edge);
	}

	.head {
		display: flex;
		flex-wrap: wrap;
		gap: 6px 10px;
		align-items: center;
	}

	.head h2 {
		font-size: 1.1rem;
	}

	.count {
		font-size: calc(0.8rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	.about {
		max-width: 70ch;
		margin: 0;
	}

	.rows {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
		gap: 16px 12px;
		padding: 0;
		margin: 0;
		list-style: none;
	}

	.rows li {
		display: grid;
		gap: 4px;
		align-content: start;
		min-width: 0;
	}

	/* The place of a tape that is on its way here is kept, and empty, until it arrives. */
	.rows li[data-flying] {
		visibility: hidden;
	}

	/* It lands: a little too big, then its own size. */
	.rows li[data-landed] {
		animation: land 520ms var(--ease-soft);
	}

	.rows li[data-landed] :global(.cassette) {
		border-color: var(--ink);
		box-shadow:
			0 var(--lift) 0 var(--ink),
			0 0 0 3px color-mix(in srgb, var(--ink) 30%, transparent);
	}

	@keyframes land {
		from {
			scale: 1.08;
		}

		55% {
			scale: 0.97;
		}

		to {
			scale: 1;
		}
	}

	.under {
		display: flex;
		gap: 6px;
		align-items: center;
		justify-content: space-between;
		min-width: 0;
		padding-inline: 2px;
	}

	.line {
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
		padding: 18px 12px;
		margin: 0;
		text-align: center;
		border: var(--edge) dashed var(--plate-edge);
		border-radius: var(--radius-card);
	}

	@media (width <= 760px) {
		.rows {
			grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
		}
	}

	/* Less motion: no bounce, and the ring round it says which one is new. */
	@media (prefers-reduced-motion: reduce) {
		.rows li[data-landed] {
			animation: none;
		}
	}
</style>
