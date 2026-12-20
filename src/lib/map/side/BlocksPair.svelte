<!--
  Ported from aturi.to (atpota-to/aturi, `testing` at ef585dd,
  src/components/explore/network/NetworkBlocksSide.tsx). Copyright (C) dame.
  MIT here (see LICENSE); GPL-3.0-or-later in aturi.

  Two accounts on the blocks layer: which of the two blocks the other, and
  the accounts that still link them.
-->
<script lang="ts">
	import Icon from '#lib/map/Icon.svelte';
	import { cap, fmt, month } from '#lib/map/format.ts';
	import { areLinked, blockMonth, blockWay } from '#lib/map/networkGraph.ts';
	import { wantProfiles } from '#lib/map/profiles.svelte.ts';
	import AccountList from '#lib/map/side/AccountList.svelte';
	import Fact from '#lib/map/side/Fact.svelte';
	import Section from '#lib/map/side/Section.svelte';
	import Who from '#lib/map/side/Who.svelte';
	import { pairCommunities, type BlocksSideProps } from '#lib/map/side/shared.ts';

	let {
		sample,
		view,
		blocks,
		levels,
		level,
		selected,
		other,
		shared,
		onOpen,
		onCompare,
		onPreview
	}: BlocksSideProps = $props();

	const a = $derived(sample.nodes[view.ids[selected]]);
	const b = $derived(sample.nodes[view.ids[other]]);
	$effect(() => wantProfiles([a.did, b.did]));
	const many = $derived(sample.link.many);
	const sentence = $derived(sample.link.sentence);
	const way = $derived(blockWay(blocks, selected, other));
	const linked = $derived(areLinked(view, selected, other));
	const communities = $derived(pairCommunities(levels, level, view, selected, other));
	const made = (from: number, to: number) =>
		month(blockMonth(sample, view, from, to)) || 'Not dated';
	const verdict = $derived(
		way === 'both'
			? 'They block each other.'
			: way === 'out'
				? `@${a.handle} blocks @${b.handle}.`
				: way === 'in'
					? `@${b.handle} blocks @${a.handle}.`
					: way === 'list'
						? blocks.listOut[selected].includes(other)
							? `@${a.handle} blocks a list @${b.handle} is on.`
							: `@${b.handle} blocks a list @${a.handle} is on.`
						: 'Neither blocks the other.'
	);
	const rows = $derived(
		shared.map((pos) => ({
			pos,
			handle: sample.nodes[view.ids[pos]].handle,
			sub: `Community ${view.clusters[view.cluster[pos]]} · ${fmt(view.degree[pos])} ${many}`
		}))
	);
</script>

<aside class="nx-pane nx-detail" aria-label="The block between two accounts" aria-live="polite">
	<button type="button" class="nx-back" onclick={() => onCompare(-1)}>
		<Icon name="back" size={14} /> @{a.handle}
	</button>
	<div class="nx-pair">
		<Who did={a.did} handle={a.handle} />
		<Who did={b.did} handle={b.handle} />
	</div>
	<p class="nx-verdict" data-block={way ?? undefined}>
		<Icon name={way ? 'ban' : 'check'} size={15} />
		{verdict}
	</p>
	<dl class="nx-facts">
		{#if way === 'out' || way === 'both'}
			<Fact k="@{a.handle}’s block" v={made(selected, other)} />
		{/if}
		{#if way === 'in' || way === 'both'}
			<Fact k="@{b.handle}’s block" v={made(other, selected)} />
		{/if}
		<Fact k="{cap(many)} in common" v={fmt(shared.length)} />
		<Fact k={communities.k} v={communities.v} />
	</dl>
	{#if way && linked}
		<p class="nx-text">
			The graph still has them as {many}: a block hides a follow without removing its record, so
			they {sentence} on paper.
		</p>
	{/if}
	<p class="nx-links">
		<button type="button" onclick={() => onOpen(other)}>Open @{b.handle}</button>
	</p>
	{#if shared.length > 0}
		<Section title="{fmt(shared.length)} {many} in common">
			<p class="nx-hint">
				The accounts both are linked to. Pick one to compare it with @{a.handle} instead.
			</p>
			{#key `${selected}:${other}`}
				<AccountList {rows} label="the ones in common" onPick={onCompare} {onPreview} />
			{/key}
		</Section>
	{/if}
</aside>
