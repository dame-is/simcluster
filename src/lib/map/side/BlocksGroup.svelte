<!--
  One community on the blocks layer: how often its accounts block each
  other community's, and are blocked by them, and inside itself, each
  against the average rate for the whole map. Picked from the key, a list
  or the map; `at` is the level of communities it was picked on.
-->
<script lang="ts">
	import Icon from '#lib/map/Icon.svelte';
	import { fmt } from '#lib/map/format.ts';
	import {
		FEW_BLOCKS,
		groupBlocks,
		ratioText,
		type BlockFlow,
		type BlockLevel
	} from '#lib/map/networkBlocks.ts';
	import CountRow from '#lib/map/side/CountRow.svelte';
	import Fact from '#lib/map/side/Fact.svelte';
	import Section from '#lib/map/side/Section.svelte';
	import Way from '#lib/map/side/Way.svelte';
	import { communityName, type BlocksSideProps } from '#lib/map/side/shared.ts';

	let {
		colorBy,
		clusterColor,
		levels,
		onSpot,
		figures,
		at,
		cluster
	}: BlocksSideProps & { figures: BlockLevel; at: number; cluster: number } = $props();

	const names = $derived(figures.clusters);
	const name = $derived(names[cluster]);
	const size = $derived(figures.size[cluster]);
	const color = $derived(clusterColor(cluster, at));
	const g = $derived(groupBlocks(figures, cluster));
	const swatch = (c: number) => (colorBy < 0 ? clusterColor(c, at) : undefined);
	const pick = (c: number) => onSpot({ kind: 'cluster', cluster: c, level: at });

	const times = (ratio: number, n: number) =>
		n ? `${ratioText(ratio, n)} as often as the map does overall` : 'never';
	// The communities it blocks most out of proportion, where there are enough blocks to say so.
	const most = (list: readonly BlockFlow[]) =>
		list
			.filter((f) => f.ratio >= 1 && f.n >= FEW_BLOCKS)
			.slice(0, 3)
			.map((f) => names[f.from === cluster ? f.to : f.from]);
	const summary = $derived.by(() => {
		const out = most(g.out);
		const into = most(g.in);
		const list = (n: string[]) =>
			n.length > 1 ? `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}` : n[0];
		const above = [
			out.length ? `their blocks on ${list(out)}` : '',
			into.length ? `blocks on them from ${list(into)}` : ''
		].filter(Boolean);
		return [
			`${name}’s accounts block other communities ${times(g.outRatio, g.outCount)}, and are blocked by them ${g.inCount ? `${ratioText(g.inRatio, g.inCount)} as often` : 'never'}.`,
			above.length ? `Above the average: ${above.join(', and ')}.` : ''
		]
			.filter(Boolean)
			.join(' ');
	});

	const top = $derived(Math.max(1e-9, ...[...g.out, ...g.in].map((f) => f.ratio)));
	const note = (f: BlockFlow) => {
		const other = f.from === cluster ? f.to : f.from;
		const who =
			f.from === cluster
				? `by ${fmt(f.by)} of ${name}’s ${fmt(size)} accounts, on ${fmt(f.on)} of ${names[other]}’s ${fmt(figures.size[other])}`
				: `by ${fmt(f.by)} of ${names[other]}’s ${fmt(figures.size[other])} accounts, on ${fmt(f.on)} of ${name}’s ${fmt(size)}`;
		return `${fmt(f.n)} ${f.n === 1 ? 'block' : 'blocks'}, ${who}${f.n < FEW_BLOCKS ? ' · few blocks' : ''}`;
	};
</script>

{#snippet flows(title: string, way: 'out' | 'in', list: readonly BlockFlow[])}
	{#snippet mark()}<Way {way} />{/snippet}
	<Section {title} tools={mark}>
		{#if list.length}
			<ul class="nx-list">
				{#each list as f (`${f.from}:${f.to}`)}
					{const other = $derived(f.from === cluster ? f.to : f.from)}
					<li>
						<CountRow
							swatch={swatch(other)}
							label="Community {names[other]}"
							count={f.n}
							value={ratioText(f.ratio, f.n)}
							of={1}
							fill={f.ratio / top}
							note={note(f)}
							onclick={() => pick(other)}
						/>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="nx-hint">None.</p>
		{/if}
	</Section>
{/snippet}

<aside
	class="nx-pane nx-detail"
	data-wrap
	aria-label="Blocks of community {name}"
	aria-live="polite"
>
	<button
		type="button"
		class="btn nx-close"
		data-kind="quiet"
		data-size="small"
		onclick={() => onSpot(null)}
		aria-label="Back to every community"
	>
		<Icon name="x" size={16} />
	</button>
	<div class="nx-group-head">
		<span class="nx-letter" style:border-color={color} style:--c={color} aria-hidden="true">
			{name}
		</span>
		<div>
			<h2>Community {communityName(levels, at, cluster)}</h2>
			<p class="mono nx-count">{fmt(size)} accounts</p>
		</div>
	</div>
	<p class="nx-text">{summary}</p>
	<dl class="nx-facts">
		<Fact k="Block someone here" v="{fmt(figures.blockers[cluster])} of {fmt(size)} accounts" />
		<Fact k="Blocked by someone here" v="{fmt(figures.blocked[cluster])} of {fmt(size)}" />
		<Fact k="Inside {name}" v="{fmt(g.inside.n)} · {ratioText(g.inside.ratio, g.inside.n)}" />
		<Fact k="On other communities" v="{fmt(g.outCount)} · {ratioText(g.outRatio, g.outCount)}" />
		<Fact k="From other communities" v="{fmt(g.inCount)} · {ratioText(g.inRatio, g.inCount)}" />
		{#if g.listOut || g.listIn}
			<Fact k="Through a block list" v="{fmt(g.listOut)} made · {fmt(g.listIn)} on it" />
		{/if}
	</dl>
	<p class="nx-hint">
		Each × compares blocks with the average rate for the whole map: 2× is twice as often, out of
		every block that could have been made. Pick a community to see it from there.
	</p>
	{@render flows(`${name} blocks`, 'out', g.out)}
	{@render flows(`Blocked by`, 'in', g.in)}
</aside>
