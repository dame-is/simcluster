<!--
  Ported from aturi.to (atpota-to/aturi, `testing` at ef585dd,
  src/components/explore/network/NetworkBlocksSide.tsx). Copyright (C) dame.
  MIT here (see LICENSE); GPL-3.0-or-later in aturi.

  One account on the blocks layer: who blocks it, who it blocks, and the
  blocks that come through a list.
-->
<script lang="ts">
	import Icon from '#lib/map/Icon.svelte';
	import { resolve } from '$app/paths';
	import { slugsFor } from '#lib/directory/members.ts';
	import { cap, fmt, month, repoUrl } from '#lib/map/format.ts';
	import { blockMonth, clusterMembers, type BlockWay } from '#lib/map/networkGraph.ts';
	import { wantProfiles } from '#lib/map/profiles.svelte.ts';
	import AccountList from '#lib/map/side/AccountList.svelte';
	import CommunitySpread from '#lib/map/side/CommunitySpread.svelte';
	import Fact from '#lib/map/side/Fact.svelte';
	import Section from '#lib/map/side/Section.svelte';
	import Way from '#lib/map/side/Way.svelte';
	import Who from '#lib/map/side/Who.svelte';
	import {
		communityName,
		SHORT,
		type AccountRowData,
		type BlocksSideProps
	} from '#lib/map/side/shared.ts';

	let {
		sample,
		view,
		blocks,
		colorBy,
		clusterColor,
		levels,
		level,
		selected,
		onOpen,
		onCompare,
		onPreview,
		onLocate
	}: BlocksSideProps = $props();

	const node = $derived(sample.nodes[view.ids[selected]]);
	const slug = $derived(slugsFor(sample.nodes)[view.ids[selected]]);
	$effect(() => wantProfiles([node.did]));
	const members = $derived(clusterMembers(view));
	const many = $derived(sample.link.many);
	const blockedBy = $derived(blocks.in[selected]);
	const blocking = $derived(blocks.out[selected]);
	const listed = $derived([...new Set([...blocks.listOut[selected], ...blocks.listIn[selected]])]);
	const theirs = $derived(new Set(blockedBy));

	// The accounts on each side, the ones with the most links in common with
	// this one first: a block from next door says more than one from across the map.
	const rows = $derived.by(() => {
		const own = new Set(view.adj[selected]);
		const common = (pos: number) => view.adj[pos].reduce((sum, o) => sum + (own.has(o) ? 1 : 0), 0);
		const make = (
			list: readonly number[],
			sub: (pos: number, n: number) => string
		): AccountRowData[] =>
			list
				.map((pos) => ({ pos, n: common(pos) }))
				.sort((a, b) => b.n - a.n || a.pos - b.pos)
				.map(({ pos, n }) => ({
					pos,
					handle: sample.nodes[view.ids[pos]].handle,
					sub: sub(pos, n)
				}));
		const inCommon = (n: number) => `${fmt(n)} ${many} in common`;
		const dated = (from: number, to: number) => {
			const made = month(blockMonth(sample, view, from, to));
			return made ? ` · ${made}` : '';
		};
		return {
			in: make(
				blocks.in[selected],
				(pos, n) =>
					`${inCommon(n)}${dated(pos, selected)}${blocks.out[selected].includes(pos) ? ' · blocked back' : ''}`
			),
			out: make(
				blocks.out[selected],
				(pos, n) =>
					`${inCommon(n)}${dated(selected, pos)}${blocks.in[selected].includes(pos) ? ' · blocks back' : ''}`
			),
			listed: make(
				listed,
				(pos, n) =>
					`${blocks.listOut[selected].includes(pos) ? 'On a list this account blocks' : 'Blocks a list this account is on'} · ${inCommon(n)}`
			)
		};
	});
</script>

{#snippet section(title: string, way: BlockWay, list: AccountRowData[], label: string)}
	{#if list.length > 0}
		{#snippet mark()}<Way {way} />{/snippet}
		<Section {title} tools={mark}>
			{#key `${selected}:${way}`}
				<AccountList rows={list} {label} first={SHORT} onPick={onCompare} {onPreview} />
			{/key}
		</Section>
	{/if}
{/snippet}

<aside class="nx-pane nx-detail" aria-label="Account details" aria-live="polite">
	<button
		type="button"
		class="btn nx-close"
		data-kind="quiet"
		data-size="small"
		onclick={() => onOpen(-1)}
		aria-label="Close details"
	>
		<Icon name="x" size={16} />
	</button>
	<Who did={node.did} handle={node.handle} />
	<dl class="nx-facts">
		<Fact k="Blocked by" v="{fmt(blockedBy.length)} of {fmt(view.ids.length - 1)} here" />
		<Fact k="Blocks" v="{fmt(blocking.length)} here" />
		<Fact k={cap(many)} v={fmt(view.degree[selected])} />
		<Fact k="Community" v={communityName(levels, level, view.cluster[selected])} />
		{#if listed.length > 0}
			<Fact k="Through a block list" v="{fmt(listed.length)} more" />
		{/if}
	</dl>
	<p class="nx-links">
		<button type="button" onclick={() => onLocate(selected)}>
			<Icon name="locate" size={13} /> Find on the map
		</button>
		<a href={resolve('/directory/[account]', { account: slug })}>Their page here</a>
		<a href={repoUrl(node.did)}>Their repo</a>
	</p>

	{#if blockedBy.length > 0 && view.clusters.length > 1}
		<Section title="Where the accounts that block them are">
			<CommunitySpread
				{view}
				{members}
				among={theirs}
				own={view.cluster[selected]}
				fine={level > 0}
				{colorBy}
				{clusterColor}
			/>
		</Section>
	{/if}

	{#if !blockedBy.length && !blocking.length && !listed.length}
		<p class="nx-text">No blocks with anyone in this graph.</p>
	{/if}
	{#if blockedBy.length > 0 || blocking.length > 0}
		<p class="nx-hint">Pick one to see what the two still have in common.</p>
	{/if}
	{@render section(
		`Blocked by ${fmt(blockedBy.length)}`,
		'in',
		rows.in,
		'the accounts that block them'
	)}
	{@render section(`Blocks ${fmt(blocking.length)}`, 'out', rows.out, 'the accounts they block')}
	{@render section(`${fmt(listed.length)} through a block list`, 'list', rows.listed, 'these')}
</aside>
