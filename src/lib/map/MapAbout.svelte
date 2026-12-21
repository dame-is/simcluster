<!--
  Ported from aturi.to (github.com/atpota-to/aturi, branch `testing` at ef585dd,
  the sections under the map in src/components/tools/SocialGraph.tsx).
  Copyright (C) dame. MIT here (see LICENSE); GPL-3.0-or-later in aturi.

  What the map is drawn from, in a dialog: what the sample shows, the blocks
  and interactions in it, the day layer and the replay read from the
  cluster's database, the live layer from Jetstream, and how each part of
  it was gathered. In the tool these sat under
  the map; the Map room has no page under its map, so they open over it.
-->
<script lang="ts" module>
	import { MIN_SPLIT, RUNS } from '#lib/map/networkCommunities.ts';

	/**
	 * How the map's finer communities are found, for the notes: unlike the
	 * file's own, they are worked out in the browser (networkCommunities.ts).
	 */
	const finerNote = (many: string) =>
		`Not in the file: found in the browser when the map’s Communities menu asks for them. Each community is split again by the same method (Louvain, resolution 1), using only the ${many} among its own accounts, so every finer community sits inside one of the file’s; the finest are each of those split once more. A community under ${MIN_SPLIT} accounts is left whole. Each split is run ${RUNS} times with the accounts in a different order and the best run kept; a finer community’s firmness is how often two of its members were put together by the other runs.`;

	/** How the layer with all four kinds weighs them, for the notes. */
	const weighNote =
		'Worked out in the browser. Each kind is first given the same share of the total, whatever its count: likes far outnumber replies, so a plain sum would show little but likes. One reply then counts for as many likes as there are likes to every reply among the accounts drawn, and likewise for quotes and reposts. The sliders under “How much each kind counts” scale those shares, and are not kept between visits. A dot’s width counts the accounts that interacted with it in any way still counted, not how often.';
</script>

<script lang="ts">
	import type { Attachment } from 'svelte/attachments';
	import Icon from '#lib/map/Icon.svelte';
	import { day, fmt } from '#lib/map/format.ts';
	import { kept } from '#lib/ui/kept.svelte.ts';
	import type { GraphSample } from '#lib/map/networkGraph.ts';
	import {
		alignInteractions,
		ALL_LAYER,
		countOf,
		INTERACTION_KINDS,
		tieLayerOf,
		viewInteractions,
		type InteractionFile
	} from '#lib/map/networkInteractions.ts';
	import { hasInteractions, loadInteractions } from '#lib/map/sample.ts';
	import { LINKS_LAYER } from '#lib/map/open.ts';

	let {
		sample,
		open = $bindable(false),
		layer,
		onLayer
	}: {
		sample: GraphSample;
		open?: boolean;
		/** The layer the map is on, as the address names it. */
		layer: string;
		onLayer: (layer: string) => void;
	} = $props();

	const onBlocks = $derived(layer === 'blocks');
	const onTies = $derived(tieLayerOf(layer) !== null);
	const onDays = $derived(layer === 'day');
	const onLive = $derived(layer === 'live');
	const onReplay = $derived(layer === 'replay');

	const titleId = $props.id();

	// Shown as a modal, so it has the top layer, the focus and Escape; this follows `open` both ways.
	// It drops in and goes back up (`dialog.drop` in src/motion.css), and what it says stays until it has gone.
	const drawn = kept(() => open || null);
	const modal: Attachment<HTMLDialogElement> = (node) => {
		if (open && !node.open) node.showModal();
		else if (!open && node.open) node.close();
	};

	// Every block in the file, whichever accounts the map is showing, counted as a whole.
	const blocks = $derived(sample.blocks?.all ?? null);
	const blockStats = $derived(
		blocks
			? [
					{ value: fmt(blocks.count), label: 'blocks between its accounts' },
					{
						value: `${fmt(blocks.blocked)} of ${fmt(blocks.accounts)}`,
						label: 'accounts are blocked by another one here'
					},
					{ value: fmt(blocks.mutual), label: 'pairs block each other' },
					{ value: fmt(blocks.listed), label: 'more blocks come through a block list' }
				]
			: []
	);
	// The interactions, read once the dialog is open (the map may not have needed them yet).
	let ties = $state.raw<InteractionFile | null>(null);
	$effect(() => {
		if (!open || ties || !hasInteractions(sample.id)) return;
		loadInteractions(sample.id).then(
			(file) => (ties = file),
			() => {}
		);
	});
	const tieTotals = $derived.by(() => {
		if (!ties) return null;
		const ix = viewInteractions(alignInteractions(sample, ties), {
			ids: sample.nodes.map((_, i) => i)
		});
		return INTERACTION_KINDS.map((k) => {
			const [value, ...rest] = countOf(k, ix.total[k]).split(' ');
			return { value, label: `${rest.join(' ')} between its accounts` };
		});
	});
	const notes = $derived([
		...sample.notes,
		...(ties ? ([['Interactions', ties.note]] as const) : []),
		['Finer communities', finerNote(sample.link.many)] as const,
		...(ties ? ([['All interactions', weighNote]] as const) : [])
	]);
	const switchLayer = (next: string) => {
		onLayer(next);
		open = false;
	};
</script>

{#snippet stats(items: readonly { value: string; label: string }[])}
	<div class="nx-highlights">
		{#each items as item (item.label)}
			<div class="card nx-figure">
				<span class="display nx-figure-value">{item.value}</span>
				<span class="nx-figure-label">{item.label}</span>
			</div>
		{/each}
	</div>
{/snippet}

<!-- A click on the backdrop closes it; Escape does the same for a keyboard. -->
<dialog
	{@attach modal}
	class="card nx-dialog drop"
	aria-labelledby={titleId}
	onclose={() => (open = false)}
	onclick={(e) => {
		if (e.target === e.currentTarget) open = false;
	}}
>
	{#if drawn.current}
		<div class="nx-dialog-body">
			<header class="nx-dialog-head">
				<h2 id={titleId}>About this map</h2>
				<button
					type="button"
					class="btn nx-close"
					data-kind="quiet"
					data-size="small"
					onclick={() => (open = false)}
					aria-label="Close"
				>
					<Icon name="x" size={16} />
				</button>
			</header>

			<section class="nx-dialog-part">
				<header>
					<h3>What the sample shows</h3>
					<span class="mono">Read on {day(sample.gathered)}</span>
				</header>
				<p>{sample.summary}</p>
				{#if sample.highlights.length > 0}
					{@render stats(sample.highlights)}
				{/if}
			</section>

			{#if blocks && sample.blocks}
				<section class="nx-dialog-part">
					<header>
						<h3>Blocks in the sample</h3>
						<span class="mono">Read on {day(sample.blocks.gathered)}</span>
					</header>
					<p>
						How often the accounts of each community block those of each other community, and of
						their own: a second layer over the map, chosen from its Layer menu. Arrows run between
						communities that block each other more often than the map does overall, and the panel
						compares every pair. Blocks are counted only for groups of at least {sample.blocks.min} accounts
						and never for one account, so the map doesn’t show who blocks whom, and the file it reads
						doesn’t hold it.
					</p>
					{@render stats(blockStats)}
					<p>
						<button
							type="button"
							class="btn"
							data-size="small"
							onclick={() => switchLayer(onBlocks ? LINKS_LAYER : 'blocks')}
						>
							{onBlocks ? `Back to ${sample.link.many} on the map` : 'Show the blocks on the map'}
						</button>
					</p>
				</section>
			{/if}

			{#if ties && tieTotals}
				<section class="nx-dialog-part">
					<header>
						<h3>Interactions in the sample</h3>
						<span class="mono">{ties.days} days to {day(ties.gathered)}</span>
					</header>
					<p>
						How often each account replied to, quoted, reposted or liked another one’s posts. Each
						is a layer of its own in the Layer menu, and “all interactions” weighs the four
						together. The lines become ties, heavier where more passed; a dot grows with the number
						of accounts here that interacted with it; and the panel lists who got and gave the most,
						the strongest ties, and which communities reach which.
					</p>
					{@render stats(tieTotals)}
					<p>
						<button
							type="button"
							class="btn"
							data-size="small"
							onclick={() => switchLayer(onTies ? LINKS_LAYER : ALL_LAYER)}
						>
							{onTies
								? `Back to ${sample.link.many} on the map`
								: 'Show all interactions on the map'}
						</button>
					</p>
				</section>
			{/if}

			<section class="nx-dialog-part">
				<header>
					<h3>Day by day</h3>
					<span class="mono">From the cluster’s database</span>
				</header>
				<p>
					The day layer, in the Layer menu, is read live from a database that a program on a server
					keeps up to date from Bluesky’s Jetstream: every record the cluster’s accounts make,
					rolled up each UTC day into counts from community to community. It draws arrows for one
					day’s replies, quotes, mentions, reposts, likes, follows or blocks, or for every kind but
					blocks weighed the same. Like the blocks layer it counts communities and never one
					account. Its communities are the broad ones of the map with every account, as they were
					when the graph above was read; members who joined since are counted but not drawn.
				</p>
				<p>
					<button
						type="button"
						class="btn"
						data-size="small"
						onclick={() => switchLayer(onDays ? LINKS_LAYER : 'day')}
					>
						{onDays ? `Back to ${sample.link.many} on the map` : 'Show a day on the map'}
					</button>
				</p>
			</section>

			<section class="nx-dialog-part">
				<header>
					<h3>As it happens</h3>
					<span class="mono">From Jetstream, in your browser</span>
				</header>
				<p>
					The live layer, the one the map opens on, listens from this page to Bluesky’s Jetstream,
					or to microcosm’s when that can’t be reached, and draws a short line each time one account
					on the map replies to, quotes, mentions, reposts, likes or follows another. Blocks are
					left out. Nothing is kept after you leave, and it stops while the page is out of sight.
					The Live button beside the room’s name pauses it. Beside it, the cluster’s database says
					how many members made any record in the last 30 minutes, asked again each minute.
				</p>
				<p>
					<button
						type="button"
						class="btn"
						data-size="small"
						onclick={() => switchLayer(onLive ? LINKS_LAYER : 'live')}
					>
						{onLive ? `Back to ${sample.link.many} on the map` : 'Listen as it happens'}
					</button>
				</p>
			</section>

			<section class="nx-dialog-part">
				<header>
					<h3>The past week</h3>
					<span class="mono">From the cluster’s database</span>
				</header>
				<p>
					The replay layer plays back the same interactions from the week before you open it, read
					an hour at a time from the database, with a bar under the map to drag or play at a minute,
					5 minutes or 15 minutes a second. The bar draws how many members were active every five
					minutes (that count began at 06:30 UTC on 19 December 2026) and marks any stretch the
					database missed. Blocks are left out here too.
				</p>
				<p>
					<button
						type="button"
						class="btn"
						data-size="small"
						onclick={() => switchLayer(onReplay ? LINKS_LAYER : 'replay')}
					>
						{onReplay ? `Back to ${sample.link.many} on the map` : 'Replay the past week'}
					</button>
				</p>
			</section>

			{#if sample.notes.length > 0}
				<section class="nx-dialog-part">
					<header>
						<h3>How it was gathered</h3>
					</header>
					<dl class="nx-notes">
						{#each notes as [term, text] (term)}
							<div>
								<dt class="mono">{term}</dt>
								<dd>{text}</dd>
							</div>
						{/each}
					</dl>
				</section>
			{/if}
		</div>
	{/if}
</dialog>
