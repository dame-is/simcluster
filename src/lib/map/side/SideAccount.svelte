<!--
  Ported from aturi.to (atpota-to/aturi, `testing` at ef585dd, NetworkSide.tsx).
  Copyright (C) dame. MIT here (see LICENSE); GPL-3.0-or-later in aturi.

  One account: what it is, where its links are, and the links themselves.
-->
<script lang="ts">
	import Icon from '#lib/map/Icon.svelte';
	import { resolve } from '$app/paths';
	import { slugsFor } from '#lib/directory/members.ts';
	import { cap, fmt, repoUrl } from '#lib/map/format.ts';
	import { clusterMembers } from '#lib/map/networkGraph.ts';
	import { wantProfiles } from '#lib/map/profiles.svelte.ts';
	import AccountList from '#lib/map/side/AccountList.svelte';
	import CommunitySpread from '#lib/map/side/CommunitySpread.svelte';
	import CrownFacts from '#lib/map/side/CrownFacts.svelte';
	import Fact from '#lib/map/side/Fact.svelte';
	import Section from '#lib/map/side/Section.svelte';
	import Who from '#lib/map/side/Who.svelte';
	import Relation from '#lib/relations/Relation.svelte';
	import ClientChooser from '#lib/clients/ClientChooser.svelte';
	import OpenInLink from '#lib/clients/OpenInLink.svelte';
	import { communityName, type SideProps } from '#lib/map/side/shared.ts';

	let {
		sample,
		view,
		clusterColor,
		colorBy,
		levels,
		level,
		selected,
		onOpen,
		onCompare,
		onPreview,
		onLocate
	}: SideProps = $props();

	// Names the list of apps the "Open in" link opens.
	const uid = $props.id();

	const node = $derived(sample.nodes[view.ids[selected]]);
	// Their page in the Directory room is named the way that room names it.
	const slugs = $derived(slugsFor(sample.nodes));
	const slug = $derived(slugs[view.ids[selected]]);
	// Someone the signed-in person knows in common with this account, if they are in the graph too.
	const pageOf = (did: string) => {
		const at = sample.nodes.findIndex((n) => n.did === did);
		return at < 0 ? undefined : resolve('/directory/[account]', { account: slugs[at] });
	};
	$effect(() => wantProfiles([node.did]));
	const members = $derived(clusterMembers(view));
	const links = $derived(view.adj[selected]);
	const mine = $derived(new Set(links));
	const many = $derived(sample.link.many);
	const one = $derived(sample.link.one);

	// How many accounts they share with each of their links: sorted into the
	// list, it shows which links sit inside the same crowd and which reach out.
	const rows = $derived(
		links.map((pos) => {
			const inCommon = view.adj[pos].reduce((sum, o) => sum + (mine.has(o) ? 1 : 0), 0);
			return {
				pos,
				handle: sample.nodes[view.ids[pos]].handle,
				sub: `Community ${view.clusters[view.cluster[pos]]} · ${fmt(inCommon)} in common`,
				inCommon
			};
		})
	);
	let order = $state<'linked' | 'common'>('linked');
	const sorted = $derived(
		order === 'common' ? [...rows].sort((a, b) => b.inCommon - a.inCommon || a.pos - b.pos) : rows
	);
</script>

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
	<Relation did={node.did} handle={node.handle} hrefFor={pageOf} />
	<dl class="nx-facts">
		<Fact k={cap(many)} v="{fmt(links.length)} of {fmt(view.ids.length - 1)}" />
		<Fact k="Community" v={communityName(levels, level, view.cluster[selected])} />
		{#each sample.facets as f, at (f.key)}
			{#if !f.list}
				<Fact k={f.label} v={f.values[node.f[at]].label} />
			{/if}
		{/each}
		{#each node.facts ?? [] as [k, v] (k)}
			<Fact {k} {v} />
		{/each}
		<CrownFacts did={node.did} />
	</dl>
	<div class="nx-links">
		<button type="button" onclick={() => onLocate(selected)}>
			<Icon name="locate" size={13} /> Find on the map
		</button>
		<a href={resolve('/directory/[account]', { account: slug })}>Their page here</a>
		<a href={repoUrl(node.did)}>Their repo</a>
		<OpenInLink did={node.did} chooser="{uid}-apps" />
	</div>
	<ClientChooser id="{uid}-apps" />

	<Section title="Where their {many} are">
		<CommunitySpread
			{view}
			{members}
			among={mine}
			own={view.cluster[selected]}
			fine={level > 0}
			{colorBy}
			{clusterColor}
		/>
	</Section>

	{#snippet orderBy()}
		{#if links.length > 1}
			<label class="nx-select nx-order">
				<span class="sr-only">Order by</span>
				<select class="field" bind:value={order}>
					<option value="linked">Most linked</option>
					<option value="common">Most in common</option>
				</select>
			</label>
		{/if}
	{/snippet}
	<Section title="{fmt(links.length)} {links.length === 1 ? one : many}" tools={orderBy}>
		{#if links.length}
			<p class="nx-hint">Pick one to see what joins the two.</p>
			{#key selected}
				<AccountList rows={sorted} label="their {many}" onPick={onCompare} {onPreview} />
			{/key}
		{:else}
			<p class="nx-text">None in this graph.</p>
		{/if}
	</Section>
</aside>
