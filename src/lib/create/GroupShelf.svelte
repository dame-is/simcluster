<!--
  The group's shelf, under the music board in Create: the tapes members have
  put up, each drawn as a cassette (./Cassette.svelte) with who put it up
  under it and, where it says so, which tape it was made from. Pressing one
  opens it on the board, as a copy for whoever opened it, unless it is their
  own.

  Above the tapes is where the open tape stands with the shelf, and the one
  thing to do about it: put it up, or change the one it was put up as. Going
  up is asked about once first, since it puts the tape in front of the whole
  group under the member's name.

  The "…" beside a tape has Copy link and Report for anyone, and Delete for
  whoever put it up (src/lib/moderation/ModMenu.svelte).

  ./group.ts decides what putting a tape up does, ./group.svelte.ts does
  it, and the tapes are records in the group's rooms space (./record.ts).
  The shelf is read with the rest of the rooms, which the room waits for
  before it shows anything (src/lib/ui/RoomShell.svelte), so there are no
  bones here.
-->
<script lang="ts">
	import { COLLECTIONS } from '#lib/atproto/config.ts';
	import { count } from '#lib/data/text.ts';
	import type { ShelfTape } from '#lib/data/types.ts';
	import ModMenu from '#lib/moderation/ModMenu.svelte';
	import Byline from '#lib/ui/Byline.svelte';
	import { fold } from '#lib/ui/motion.ts';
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
	const name = $derived(studio.tape.name);

	/** Whether putting the open tape up is being asked about. */
	let asking = $state(false);
	/** What came of the last thing asked for. */
	let told = $state('');

	// A different tape on the board is a different question. Its id is read by itself, so that a change to the tape is not taken for another tape.
	const openId = $derived(studio.tape.id);
	$effect(() => {
		void openId;
		asking = false;
		told = '';
		groupShelf.heard();
	});

	const standing = $derived(groupShelf.standing);

	const voices = $derived(studio.tape.tracks.some((track) => track.kind === 'voice'));

	function put() {
		asking = false;
		told = groupShelf.put().words;
	}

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
		Tapes that members of the group have put up. Press one to play it on the board. Keeping it, or
		changing anything on it, makes a copy of your own, and what you make of it can go up beside it
		as made from theirs.
	</p>

	<div class="standing">
		<p>{standing.words}</p>
		{#if standing.act === 'change'}
			<button class="cr-cap" type="button" onclick={put}>Change the one on the shelf</button>
		{:else if standing.act === 'put' && !asking}
			<button class="cr-cap" type="button" aria-expanded="false" onclick={() => (asking = true)}>
				Put it up
			</button>
		{/if}
	</div>

	{#if asking && standing.act === 'put'}
		<aside class="ask card" transition:fold>
			<p>
				<strong>Put “{name}” on the group’s shelf?</strong>
				Everyone in the group will be able to play it, keep a copy of it and make something from it, and
				it will say it is by you.
				{#if groupShelf.source}
					It will say it was made from “{groupShelf.source.tape.name}” by
					{groupShelf.source.by.name}.
				{/if}
				{#if voices}
					A voice’s take stays in this browser: the tape goes up without it.
				{/if}
				You can change it or take it down afterwards.
			</p>
			<div class="cr-row">
				<button class="btn" data-kind="primary" type="button" onclick={put}>Put it up</button>
				<button class="btn" type="button" onclick={() => (asking = false)}>Not now</button>
			</div>
		</aside>
	{/if}

	<p class="small told" role="status">{groupShelf.refusal || told}</p>

	{#if tapes.length}
		<ul class="rows">
			{#each tapes as entry (entry.id)}
				{const from = $derived(madeFrom(entry, tapes))}
				{const made = $derived(remixesOf(entry, tapes))}
				<li>
					<Cassette {entry} here={here === entry.id} onopen={() => open(entry)} />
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
			Nothing on the shelf yet. The first tape put up is here for everyone in the group.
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
		gap: 10px;
		align-items: baseline;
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

	/* Where the open tape stands with the shelf: a plate, like the deck's. */
	.standing {
		display: flex;
		flex-wrap: wrap;
		gap: 8px 14px;
		align-items: center;
		justify-content: space-between;
		padding: 10px 12px;
		background: var(--plate);
		border: var(--edge) solid var(--plate-edge);
		border-radius: var(--radius-card);
	}

	.standing p {
		flex: 1 1 24ch;
		min-width: 0;
		margin: 0;
		overflow-wrap: anywhere;
	}

	.ask {
		display: grid;
		gap: 10px;
		padding: 12px 14px;
		border-color: var(--ink);
		border-left-width: 6px;
	}

	.ask p {
		max-width: 70ch;
		margin: 0;
	}

	.told {
		min-height: 1.3em;
		margin: 0;
	}

	.told:empty {
		display: none;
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
</style>
