<!--
  Ported from aturi.to (atpota-to/aturi, `testing` at ef585dd, NetworkSide.tsx).
  Copyright (C) dame. MIT here (see LICENSE); GPL-3.0-or-later in aturi.

  Two accounts: whether they are linked, and what joins them.
-->
<script lang="ts">
	import Icon from '#lib/map/Icon.svelte';
	import { cap, fmt, pct } from '#lib/map/format.ts';
	import { areLinked } from '#lib/map/networkGraph.ts';
	import { wantProfiles } from '#lib/map/profiles.svelte.ts';
	import AccountList from '#lib/map/side/AccountList.svelte';
	import Fact from '#lib/map/side/Fact.svelte';
	import Section from '#lib/map/side/Section.svelte';
	import Who from '#lib/map/side/Who.svelte';
	import { pairCommunities, type SideProps } from '#lib/map/side/shared.ts';

	let {
		sample,
		view,
		levels,
		level,
		selected,
		other,
		shared,
		chain,
		onOpen,
		onCompare,
		onPreview
	}: SideProps = $props();

	const a = $derived(sample.nodes[view.ids[selected]]);
	const b = $derived(sample.nodes[view.ids[other]]);
	$effect(() => wantProfiles([a.did, b.did]));
	const linked = $derived(areLinked(view, selected, other));
	const many = $derived(sample.link.many);
	const sentence = $derived(sample.link.sentence);
	const communities = $derived(pairCommunities(levels, level, view, selected, other));
	const share = (pos: number) =>
		view.degree[pos] ? pct((100 * shared.length) / view.degree[pos]) : '–';
	const rows = $derived(
		shared.map((pos) => ({
			pos,
			handle: sample.nodes[view.ids[pos]].handle,
			sub: `Community ${view.clusters[view.cluster[pos]]} · ${fmt(view.degree[pos])} ${many}`
		}))
	);
	const through = $derived(
		chain && chain.length > 2
			? chain.slice(1, -1).map((pos) => `@${sample.nodes[view.ids[pos]].handle}`)
			: []
	);
</script>

<aside class="nx-pane nx-detail" aria-label="How two accounts are connected" aria-live="polite">
	<button type="button" class="nx-back" onclick={() => onCompare(-1)}>
		<Icon name="back" size={14} /> @{a.handle}
	</button>
	<div class="nx-pair">
		<Who did={a.did} handle={a.handle} />
		<Who did={b.did} handle={b.handle} />
	</div>
	<p class="nx-verdict" data-linked={linked ? '' : undefined}>
		<Icon name={linked ? 'check' : 'x'} size={15} />
		{linked ? `They ${sentence}.` : `They don’t ${sentence}.`}
	</p>
	<dl class="nx-facts">
		<Fact k="{cap(many)} in common" v={fmt(shared.length)} />
		<Fact k="Of @{a.handle}’s {fmt(view.degree[selected])}" v={share(selected)} />
		<Fact k="Of @{b.handle}’s {fmt(view.degree[other])}" v={share(other)} />
		<Fact k={communities.k} v={communities.v} />
	</dl>
	{#if !linked && !shared.length}
		<p class="nx-text">
			{through.length
				? `No ${many} in common. The shortest chain between them runs through ${through.join(', then ')}.`
				: 'Nothing in this graph joins them.'}
		</p>
	{/if}
	<p class="nx-links">
		<button type="button" onclick={() => onOpen(other)}>Open @{b.handle}</button>
	</p>
	{#if shared.length > 0}
		<Section title="{fmt(shared.length)} in common">
			<p class="nx-hint">Pick one to compare it with @{a.handle} instead.</p>
			{#key `${selected}:${other}`}
				<AccountList {rows} label="the ones in common" onPick={onCompare} {onPreview} />
			{/key}
		</Section>
	{/if}
</aside>
