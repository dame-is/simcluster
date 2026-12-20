<!--
  Two accounts on an interaction layer: what passed each way, kind by kind,
  whether they are mutuals, and the mutuals they have in common.
-->
<script lang="ts">
	import Icon from '#lib/map/Icon.svelte';
	import { cap, fmt } from '#lib/map/format.ts';
	import { areLinked } from '#lib/map/networkGraph.ts';
	import {
		countOf,
		INTERACTION_KINDS,
		KIND_WORDS,
		kindsBetween,
		tieWay
	} from '#lib/map/networkInteractions.ts';
	import { wantProfiles } from '#lib/map/profiles.svelte.ts';
	import AccountList from '#lib/map/side/AccountList.svelte';
	import Fact from '#lib/map/side/Fact.svelte';
	import Section from '#lib/map/side/Section.svelte';
	import Who from '#lib/map/side/Who.svelte';
	import { pairCommunities, tieText, tieWords, type TiesSideProps } from '#lib/map/side/shared.ts';

	let {
		sample,
		view,
		ix,
		ties,
		layer,
		days,
		levels,
		level,
		selected,
		other,
		shared,
		onOpen,
		onCompare,
		onPreview
	}: TiesSideProps = $props();

	const a = $derived(sample.nodes[view.ids[selected]]);
	const b = $derived(sample.nodes[view.ids[other]]);
	$effect(() => wantProfiles([a.did, b.did]));
	const words = $derived(tieWords(layer));
	const many = $derived(sample.link.many);
	const sentence = $derived(sample.link.sentence);
	const way = $derived(tieWay(ties, selected, other));
	const linked = $derived(areLinked(view, selected, other));
	const communities = $derived(pairCommunities(levels, level, view, selected, other));
	const there = $derived(kindsBetween(ix, selected, other));
	const back = $derived(kindsBetween(ix, other, selected));
	// One kind: the counts each way. All four: which way, with the counts in the table below.
	const verdict = $derived.by(() => {
		if (!way) return `No ${words.many} either way in the ${days} days.`;
		if (layer === 'all') {
			if (way === 'both') return 'They interacted with each other.';
			const [from, to] = way === 'out' ? [a, b] : [b, a];
			return `@${from.handle} interacted with @${to.handle}, and not back.`;
		}
		if (way === 'both')
			return `${cap(tieText(ix, ties, selected, other))} from @${a.handle}, ${fmt(back[layer])} back.`;
		const [from, n] = way === 'out' ? [a, there[layer]] : [b, back[layer]];
		return `${cap(countOf(layer, n))} from @${from.handle}, none back.`;
	});
	const unread = $derived(
		[selected, other]
			.filter((pos) => ix.unread.has(pos))
			.map((pos) => `@${sample.nodes[view.ids[pos]].handle}`)
	);
	const rows = $derived(
		shared.map((pos) => ({
			pos,
			handle: sample.nodes[view.ids[pos]].handle,
			sub: `Community ${view.clusters[view.cluster[pos]]} · ${fmt(view.degree[pos])} ${many}`
		}))
	);
</script>

<aside class="nx-pane nx-detail" aria-label="What passed between two accounts" aria-live="polite">
	<button type="button" class="nx-back" onclick={() => onCompare(-1)}>
		<Icon name="back" size={14} /> @{a.handle}
	</button>
	<div class="nx-pair">
		<Who did={a.did} handle={a.handle} />
		<Who did={b.did} handle={b.handle} />
	</div>
	<p class="nx-verdict" data-linked={way ? '' : undefined}>
		<Icon name={way ? 'check' : 'x'} size={15} />
		{verdict}
	</p>
	<table class="nx-table">
		<caption class="sr-only">What each of the two gave the other, in the {days} days</caption>
		<thead>
			<tr>
				<th scope="col"><span class="sr-only">Kind</span></th>
				<th scope="col" title="From @{a.handle}"><span class="sr-only">From</span> @{a.handle}</th>
				<th scope="col" title="From @{b.handle}"><span class="sr-only">From</span> @{b.handle}</th>
			</tr>
		</thead>
		<tbody>
			{#each INTERACTION_KINDS as kind (kind)}
				<tr>
					<th scope="row">{cap(KIND_WORDS[kind].many)}</th>
					<td class="mono">{fmt(there[kind])}</td>
					<td class="mono">{fmt(back[kind])}</td>
				</tr>
			{/each}
		</tbody>
	</table>
	<dl class="nx-facts">
		<Fact k={cap(many)} v={linked ? `Yes, they ${sentence}` : `No, they don’t ${sentence}`} />
		<Fact k="{cap(many)} in common" v={fmt(shared.length)} />
		<Fact k={communities.k} v={communities.v} />
	</dl>
	{#if unread.length > 0}
		<p class="nx-hint">
			{unread.join(' and ')}: not read, so what {unread.length === 1 ? 'it' : 'each'} gave is missing.
		</p>
	{/if}
	<p class="nx-links">
		<button type="button" onclick={() => onOpen(other)}>Open @{b.handle}</button>
	</p>
	{#if shared.length > 0}
		<Section title="{fmt(shared.length)} {many} in common">
			<p class="nx-hint">Pick one to compare it with @{a.handle} instead.</p>
			{#key `${selected}:${other}`}
				<AccountList {rows} label="the ones in common" onPick={onCompare} {onPreview} />
			{/key}
		</Section>
	{/if}
</aside>
