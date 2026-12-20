<!--
  Ported from aturi.to (github.com/atpota-to/aturi, branch `testing` at ef585dd,
  the sections under the map in src/components/tools/SocialGraph.tsx).
  Copyright (C) dame. MIT here (see LICENSE); GPL-3.0-or-later in aturi.

  What the map is drawn from, in a dialog: what the sample shows, the blocks
  in it, and how each part of it was gathered. In the tool these sat under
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
</script>

<script lang="ts">
	import type { Attachment } from 'svelte/attachments';
	import Icon from '#lib/map/Icon.svelte';
	import { day, fmt } from '#lib/map/format.ts';
	import { viewBlocks, type GraphSample } from '#lib/map/networkGraph.ts';

	let {
		sample,
		open = $bindable(false),
		onBlocks,
		onLayer
	}: {
		sample: GraphSample;
		open?: boolean;
		/** Whether the map is on its blocks layer. */
		onBlocks: boolean;
		onLayer: (layer: string) => void;
	} = $props();

	const titleId = $props.id();

	// Shown as a modal, so it has the top layer, the focus and Escape; this follows `open` both ways.
	const modal: Attachment<HTMLDialogElement> = (node) => {
		if (open && !node.open) node.showModal();
		else if (!open && node.open) node.close();
	};

	// Every block in the file, whichever accounts the map is showing.
	const blocks = $derived(viewBlocks(sample, { ids: sample.nodes.map((_, i) => i) }));
	const blockStats = $derived(
		blocks
			? [
					{ value: fmt(blocks.count), label: 'blocks between its accounts' },
					{
						value: `${fmt(blocks.in.filter((list) => list.length).length)} of ${fmt(sample.nodes.length)}`,
						label: 'accounts are blocked by another one here'
					},
					{ value: fmt(blocks.mutual), label: 'pairs block each other' },
					{ value: fmt(blocks.listed), label: 'more blocks come through a block list' }
				]
			: []
	);
	const notes = $derived([
		...sample.notes,
		['Finer communities', finerNote(sample.link.many)] as const
	]);
	const switchLayer = () => {
		onLayer(onBlocks ? '' : 'blocks');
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
	class="card nx-dialog"
	aria-labelledby={titleId}
	onclose={() => (open = false)}
	onclick={(e) => {
		if (e.target === e.currentTarget) open = false;
	}}
>
	{#if open}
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
						The same accounts, joined wherever one blocks another: a second layer over the map,
						chosen from its Layer menu. The lines become blocks, a dot grows with the number of
						accounts here that block it, and the panel lists who is blocked most, who blocks most,
						and which communities block which.
					</p>
					{@render stats(blockStats)}
					<p>
						<button type="button" class="btn" data-size="small" onclick={switchLayer}>
							{onBlocks ? `Back to ${sample.link.many} on the map` : 'Show the blocks on the map'}
						</button>
					</p>
				</section>
			{/if}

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
