<!--
  Ported from aturi.to (atpota-to/aturi, `testing` at ef585dd,
  src/components/explore/network/NetworkBlocksSide.tsx), and since changed
  to count communities only. Copyright (C) dame.
  MIT here (see LICENSE); GPL-3.0-or-later in aturi.

  The blocks as a whole, by community: how many stay inside one, a grid of
  who blocks whom, the communities that block the rest most, the pairs most
  out of proportion, and when the blocks were made. Every figure is about a
  group; no account is named.
-->
<script lang="ts">
	import { day, fmt, pct } from '#lib/map/format.ts';
	import {
		averageRate,
		blockFlow,
		blockFlows,
		FEW_BLOCKS,
		groupBlocks,
		insideShare,
		ratioText,
		type BlockFlow,
		type BlockLevel
	} from '#lib/map/networkBlocks.ts';
	import CountRow from '#lib/map/side/CountRow.svelte';
	import Fact from '#lib/map/side/Fact.svelte';
	import Section from '#lib/map/side/Section.svelte';
	import { sameSpot, type BlocksSideProps, type Spot } from '#lib/map/side/shared.ts';

	/** How many pairs "Between communities" lists before "Show all". */
	const BETWEEN = 12;
	/** The ratio the grid's darkest cell stands for: anything above is as dark. */
	const TOP = 4;

	let {
		sample,
		colorBy,
		clusterColor,
		level,
		spot,
		onSpot,
		blocks,
		gathered,
		min,
		figures
	}: BlocksSideProps & { figures: BlockLevel } = $props();

	const many = $derived(sample.link.many);
	const names = $derived(figures.clusters);
	const swatch = (c: number) => (colorBy < 0 ? clusterColor(c) : undefined);
	const spotOf = (c: number): Spot => ({ kind: 'cluster', cluster: c, level });
	const toggle = (c: number) => onSpot(sameSpot(spot, spotOf(c)) ? null : spotOf(c));

	const perThousand = $derived((1000 * averageRate(figures)).toFixed(1));
	const share = $derived(insideShare(figures));
	const verdict = $derived.by(() => {
		if (!blocks.count || !share.expected) return '';
		const r = share.inside / share.expected;
		if (r < 0.85) return 'So blocks here run between communities more than inside them.';
		if (r > 1.15) return 'So blocks here stay inside communities more than chance would have them.';
		return 'So which community an account is in makes little difference to where its blocks fall.';
	});

	// Stronger the further above the average, by the square root so the average itself is half way.
	const heat = (f: BlockFlow) => Math.sqrt(Math.min(f.ratio, TOP) / TOP);
	const grid = $derived.by(() => {
		const average = averageRate(figures);
		return names.map((_, from) => names.map((__, to) => blockFlow(figures, from, to, average)));
	});
	const cellText = (f: BlockFlow) =>
		f.n
			? `${names[f.from]} blocks ${f.from === f.to ? 'itself' : names[f.to]}: ${ratioText(f.ratio, f.n)} the average, ${fmt(f.n)} ${f.n === 1 ? 'block' : 'blocks'}`
			: `${names[f.from]} blocks ${f.from === f.to ? 'itself' : names[f.to]}: no blocks`;

	const groups = $derived(
		names
			.map((_, c) => ({ c, g: groupBlocks(figures, c) }))
			.sort((p, q) => q.g.outRatio - p.g.outRatio || p.c - q.c)
	);
	const topOut = $derived(Math.max(1e-9, ...groups.map(({ g }) => g.outRatio)));

	const between = $derived(blockFlows(figures).filter((f) => f.n > 0));
	let allBetween = $state(false);
	const betweenShown = $derived(allBetween ? between : between.slice(0, BETWEEN));
	const topRatio = $derived(Math.max(1e-9, ...between.map((f) => f.ratio)));
	const spread = (f: BlockFlow) => {
		const size = figures.size;
		const who =
			f.from === f.to
				? `by ${fmt(f.by)} of its ${fmt(size[f.from])} accounts, on ${fmt(f.on)} of them`
				: `by ${fmt(f.by)} of ${names[f.from]}’s ${fmt(size[f.from])} accounts, on ${fmt(f.on)} of ${names[f.to]}’s ${fmt(size[f.to])}`;
		return `${fmt(f.n)} ${f.n === 1 ? 'block' : 'blocks'}, ${who}${f.n < FEW_BLOCKS ? ' · few blocks' : ''}`;
	};

	const topYear = $derived(Math.max(1, ...blocks.years.map(([, n]) => n)));
</script>

<aside class="nx-pane" data-wrap aria-label="Blocks between communities in {sample.title}">
	<div class="nx-about">
		<h2>Blocks between communities</h2>
		<p class="nx-text">
			How often the accounts of each community block the accounts of each, read on {day(gathered)}.
			Blocks are counted only for groups of at least {min} accounts, never for one account, so the map
			doesn’t show who blocks whom.
		</p>
		<p class="mono nx-count">
			{fmt(blocks.count)} blocks · {names.length} communities · {perThousand} per 1,000 possible
		</p>
	</div>
	<dl class="nx-facts">
		<Fact k="Block someone here" v="{fmt(blocks.blockers)} of {fmt(blocks.accounts)} accounts" />
		<Fact k="Blocked by someone here" v="{fmt(blocks.blocked)} of {fmt(blocks.accounts)}" />
		<Fact k="Pairs that block each other" v={fmt(blocks.mutual)} />
		<Fact k="Blocked, and still {many}" v="{fmt(blocks.linked)} pairs" />
		{#if blocks.listed > 0}
			<Fact k="Through a block list" v="{fmt(blocks.listed)} more" />
		{/if}
	</dl>

	{#if blocks.count > 0}
		<Section title="Inside or across">
			<p class="nx-text">
				{pct(100 * share.inside)} of blocks fall inside a community. If blocks took no notice of communities,
				{pct(100 * share.expected)} would. {verdict}
			</p>
		</Section>

		<Section title="Who blocks whom" meta="rows block columns">
			<table class="nx-heat">
				<caption class="sr-only">
					How often each community (a row) blocks each (a column), against the average rate for the
					whole map
				</caption>
				<thead>
					<tr>
						<th scope="col"><span class="sr-only">Blocks</span></th>
						{#each names as name (name)}
							<th scope="col" title="Community {name}">{name}</th>
						{/each}
					</tr>
				</thead>
				<tbody>
					{#each grid as row, from (names[from])}
						<tr data-on={sameSpot(spot, spotOf(from)) ? '' : undefined}>
							<th scope="row">
								<button
									type="button"
									class="nx-heat-pick"
									aria-pressed={sameSpot(spot, spotOf(from))}
									title="Community {names[from]}: its own figures"
									onclick={() => toggle(from)}
								>
									{#if swatch(from)}
										<span class="nx-swatch" style:background={swatch(from)} aria-hidden="true"
										></span>
									{/if}
									{names[from]}
								</button>
							</th>
							{#each row as f (f.to)}
								<td
									style:--heat={heat(f)}
									data-none={f.n ? undefined : ''}
									data-few={f.n && f.n < FEW_BLOCKS ? '' : undefined}
									title={cellText(f)}
								>
									<span class="sr-only">{cellText(f)}</span>
								</td>
							{/each}
						</tr>
					{/each}
				</tbody>
			</table>
			<div class="nx-heat-key" aria-hidden="true">
				<div class="nx-heat-ramp"></div>
				<span class="nx-heat-tick" style:left="0%">0×</span>
				<span class="nx-heat-tick" style:left="50%">1× average</span>
				<span class="nx-heat-tick" style:left="{100 * Math.sqrt(2 / TOP)}%">2×</span>
				<span class="nx-heat-tick" style:left="100%">{TOP}×+</span>
			</div>
			<p class="nx-hint">
				Each cell is the blocks one community’s accounts made on the other’s, out of every block
				they could have made, against the same share for the whole map. Striped cells rest on fewer
				than
				{FEW_BLOCKS} blocks. Pick a community for its own figures.
			</p>
		</Section>

		<Section title="Communities" meta="block others most first">
			<ul class="nx-list">
				{#each groups as { c, g } (c)}
					<li>
						<CountRow
							swatch={swatch(c)}
							label="Community {names[c]}"
							count={g.outCount}
							value={ratioText(g.outRatio, g.outCount)}
							of={1}
							fill={g.outRatio / topOut}
							note="Blocked by the rest {ratioText(g.inRatio, g.inCount)} · {fmt(
								figures.blockers[c]
							)} of {fmt(figures.size[c])} block someone"
							pressed={sameSpot(spot, spotOf(c))}
							onclick={() => toggle(c)}
						/>
					</li>
				{/each}
			</ul>
		</Section>

		<Section title="Between communities" meta="most out of proportion first">
			<ul class="nx-list">
				{#each betweenShown as f (`${f.from}:${f.to}`)}
					<li>
						<CountRow
							swatch={swatch(f.from)}
							label={f.from === f.to
								? `Inside ${names[f.from]}`
								: `${names[f.from]} blocks ${names[f.to]}`}
							count={f.n}
							value={ratioText(f.ratio, f.n)}
							of={1}
							fill={f.ratio / topRatio}
							note={spread(f)}
							pressed={sameSpot(spot, spotOf(f.from))}
							onclick={() => toggle(f.from)}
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

	{#if blocks.years.length > 0}
		<Section title="When they were made" meta="by year">
			<ul class="nx-list">
				{#each blocks.years as [year, n] (year)}
					<li><CountRow label={year} count={n} of={topYear} /></li>
				{/each}
			</ul>
		</Section>
	{/if}
</aside>
