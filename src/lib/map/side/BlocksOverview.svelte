<!--
  Ported from aturi.to (atpota-to/aturi, `testing` at ef585dd,
  src/components/explore/network/NetworkBlocksSide.tsx). Copyright (C) dame.
  MIT here (see LICENSE); GPL-3.0-or-later in aturi.

  The blocks as a whole: who is blocked most, who blocks most, which
  communities block which, and when.
-->
<script lang="ts">
	import Icon from '#lib/map/Icon.svelte';
	import { day, fmt } from '#lib/map/format.ts';
	import { blockedPairs, blocksBetween, blockYears } from '#lib/map/networkGraph.ts';
	import AccountList from '#lib/map/side/AccountList.svelte';
	import CountRow from '#lib/map/side/CountRow.svelte';
	import Fact from '#lib/map/side/Fact.svelte';
	import Section from '#lib/map/side/Section.svelte';
	import { SHORT, type BlocksSideProps } from '#lib/map/side/shared.ts';

	/** How many pairs of communities "Between communities" lists before "Show all": every pair of the file's, in the sample. */
	const BETWEEN = 12;

	let { sample, view, blocks, colorBy, clusterColor, onOpen, onPair, onPreview }: BlocksSideProps =
		$props();

	const many = $derived(sample.link.many);
	const pairs = (n: number) => `${fmt(n)} ${n === 1 ? 'pair' : 'pairs'}`;
	const handleOf = (pos: number) => sample.nodes[view.ids[pos]].handle;
	const ranked = $derived.by(() => {
		const all = view.ids.map((_, pos) => pos);
		const by = (lists: number[][]) =>
			all
				.filter((pos) => lists[pos].length)
				.sort((a, b) => lists[b].length - lists[a].length || a - b);
		return { blocked: by(blocks.in), blocking: by(blocks.out) };
	});
	const between = $derived(blocksBetween(view, blocks));
	// Split finer, every pair of communities is a row: hundreds of them. The fullest come first.
	let allBetween = $state(false);
	const betweenShown = $derived(allBetween ? between : between.slice(0, BETWEEN));
	const years = $derived(blockYears(sample, view, blocks));
	const close = $derived(blockedPairs(view, blocks));
	const still = $derived(close.reduce((sum, pair) => sum + (pair.linked ? 1 : 0), 0));
	const rate = (row: { count: number; possible: number }) => (1000 * row.count) / row.possible;
	const topRate = $derived(Math.max(1e-9, ...between.map(rate)));
	const topYear = $derived(Math.max(1, ...years.map((y) => y.count)));
	const row = (pos: number, first: 'in' | 'out') => ({
		pos,
		handle: handleOf(pos),
		sub:
			first === 'in'
				? `Blocked by ${fmt(blocks.in[pos].length)} · blocks ${fmt(blocks.out[pos].length)}`
				: `Blocks ${fmt(blocks.out[pos].length)} · blocked by ${fmt(blocks.in[pos].length)}`
	});
</script>

<aside class="nx-pane" aria-label="Blocks in {sample.title}">
	<div class="nx-about">
		<h2>Blocks in {sample.title}</h2>
		<p class="nx-text">
			Every block one of these accounts has on another{sample.blocks
				? `, read on ${day(sample.blocks.gathered)}`
				: ''}. Each account sits where its {many} put it; the lines are now blocks, and a dot is as wide
			as the number of accounts here that block it.
		</p>
		<p class="mono nx-count">
			{fmt(blocks.count)} blocks · {pairs(blocks.pairs)} · {fmt(blocks.mutual)} both ways
		</p>
	</div>
	<dl class="nx-facts">
		<Fact k="Blocked by someone here" v="{fmt(ranked.blocked.length)} of {fmt(view.ids.length)}" />
		<Fact k="Block someone here" v="{fmt(ranked.blocking.length)} of {fmt(view.ids.length)}" />
		<Fact k="Blocked, and still {many}" v={pairs(still)} />
		{#if blocks.listed > 0}
			<Fact k="Through a block list" v="{fmt(blocks.listed)} more" />
		{/if}
	</dl>

	<Section title="Most blocked" meta="by accounts here">
		<AccountList
			rows={ranked.blocked.map((pos) => row(pos, 'in'))}
			label="the blocked"
			first={SHORT}
			onPick={onOpen}
			{onPreview}
		/>
	</Section>

	<Section title="Block the most" meta="accounts here">
		<AccountList
			rows={ranked.blocking.map((pos) => row(pos, 'out'))}
			label="the ones who block"
			first={SHORT}
			onPick={onOpen}
			{onPreview}
		/>
	</Section>

	{#if view.clusters.length > 1}
		<Section title="Between communities" meta="fullest first">
			<ul class="nx-list">
				{#each betweenShown as r (`${r.from}:${r.to}`)}
					<li>
						<CountRow
							swatch={colorBy < 0 ? clusterColor(r.from) : undefined}
							label={r.from === r.to
								? `Inside ${view.clusters[r.from]}`
								: `${view.clusters[r.from]} blocks ${view.clusters[r.to]}`}
							count={r.count}
							of={1}
							fill={rate(r) / topRate}
							note="{rate(r).toFixed(1)} per 1,000 possible"
						/>
					</li>
				{/each}
			</ul>
			{#if between.length > BETWEEN}
				<button type="button" class="nx-more" onclick={() => (allBetween = !allBetween)}>
					{allBetween ? 'Show fewer' : `Show all ${fmt(between.length)}`}
				</button>
			{/if}
		</Section>
	{/if}

	{#if years.length > 0}
		<Section title="When they were made" meta="by year">
			<ul class="nx-list">
				{#each years as y (y.year)}
					<li><CountRow label={y.year} count={y.count} of={topYear} /></li>
				{/each}
			</ul>
		</Section>
	{/if}

	{#if close.length > 0}
		<Section title="Blocks inside a crowd" meta="most {many} in common">
			<ul class="nx-list">
				{#each close.slice(0, SHORT) as pair (`${pair.from}:${pair.to}`)}
					<li>
						<button
							type="button"
							class="nx-person"
							onclick={() => onPair(pair.from, pair.to)}
							onmouseenter={() => onPreview(pair.to)}
							onmouseleave={() => onPreview(-1)}
							onfocus={() => onPreview(pair.to)}
							onblur={() => onPreview(-1)}
						>
							<span class="nx-person-face" aria-hidden="true"><Icon name="ban" size={13} /></span>
							<span class="nx-person-names">
								<span class="nx-person-name">
									{handleOf(pair.from)}
									{pair.both ? 'and' : 'blocks'}
									{handleOf(pair.to)}
								</span>
								<span class="nx-person-sub">
									{pair.both ? 'Block each other · ' : ''}{fmt(pair.common)}
									{many} in common
								</span>
							</span>
						</button>
					</li>
				{/each}
			</ul>
		</Section>
	{/if}
</aside>
