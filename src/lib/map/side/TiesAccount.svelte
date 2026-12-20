<!--
  One account on an interaction layer: how much it got and gave, from and
  to how many accounts here, where those accounts are, and each of them,
  the strongest first.
-->
<script lang="ts">
	import Icon from '#lib/map/Icon.svelte';
	import { resolve } from '$app/paths';
	import { slugsFor } from '#lib/directory/members.ts';
	import { cap, day, fmt, repoUrl } from '#lib/map/format.ts';
	import { clusterMembers } from '#lib/map/networkGraph.ts';
	import {
		describeKinds,
		KIND_WORDS,
		kindTotals,
		type TieWay
	} from '#lib/map/networkInteractions.ts';
	import { wantProfiles } from '#lib/map/profiles.svelte.ts';
	import AccountList from '#lib/map/side/AccountList.svelte';
	import CommunitySpread from '#lib/map/side/CommunitySpread.svelte';
	import CrownFacts from '#lib/map/side/CrownFacts.svelte';
	import Fact from '#lib/map/side/Fact.svelte';
	import Section from '#lib/map/side/Section.svelte';
	import Way from '#lib/map/side/Way.svelte';
	import Who from '#lib/map/side/Who.svelte';
	import Relation from '#lib/relations/Relation.svelte';
	import ClientChooser from '#lib/clients/ClientChooser.svelte';
	import OpenInLink from '#lib/clients/OpenInLink.svelte';
	import {
		communityName,
		SHORT,
		tieText,
		tieWords,
		type AccountRowData,
		type TiesSideProps
	} from '#lib/map/side/shared.ts';

	let {
		sample,
		view,
		ix,
		ties,
		layer,
		colorBy,
		clusterColor,
		levels,
		level,
		selected,
		onOpen,
		onCompare,
		onPreview,
		onLocate
	}: TiesSideProps = $props();

	// Names the list of apps the "Open in" link opens.
	const uid = $props.id();

	const node = $derived(sample.nodes[view.ids[selected]]);
	const slugs = $derived(slugsFor(sample.nodes));
	const slug = $derived(slugs[view.ids[selected]]);
	// Someone the signed-in person knows in common with this account, if they are in the graph too.
	const pageOf = (did: string) => {
		const at = sample.nodes.findIndex((n) => n.did === did);
		return at < 0 ? undefined : resolve('/directory/[account]', { account: slugs[at] });
	};
	$effect(() => wantProfiles([node.did]));
	const members = $derived(clusterMembers(view));
	const words = $derived(tieWords(layer));
	const many = $derived(sample.link.many);
	const got = $derived(ties.in[selected]);
	const gave = $derived(ties.out[selected]);
	const reached = $derived(new Set(gave.keys()));
	const mutual = $derived(new Set(view.adj[selected]));
	const both = $derived([...gave.keys()].filter((b) => got.has(b)).length);
	const unread = $derived(ix.unread.has(selected));
	const short = $derived(
		(ix.short.get(selected) ?? []).filter((s) => layer === 'all' || s.kind === layer)
	);
	// Partners who are not mutuals: ties the follow graph does not show.
	const strangers = $derived(
		[...new Set([...gave.keys(), ...got.keys()])].filter((b) => !mutual.has(b)).length
	);

	const rows = $derived.by(() => {
		const make = (map: Map<number, number>, way: 'in' | 'out'): AccountRowData[] =>
			[...map]
				.sort((p, q) => q[1] - p[1] || p[0] - q[0])
				.map(([pos]) => {
					const back = way === 'in' ? gave.has(pos) : got.has(pos);
					const text =
						way === 'in' ? tieText(ix, ties, pos, selected) : tieText(ix, ties, selected, pos);
					return {
						pos,
						handle: sample.nodes[view.ids[pos]].handle,
						sub: `${text} · ${mutual.has(pos) ? many : `not ${many}`}${back ? ' · both ways' : ''}`
					};
				});
		return { in: make(got, 'in'), out: make(gave, 'out') };
	});
</script>

{#snippet section(title: string, way: TieWay, list: AccountRowData[], label: string)}
	{#if list.length > 0}
		{#snippet mark()}<Way {way} tie />{/snippet}
		<Section {title} tools={mark}>
			{#key `${selected}:${way}:${layer}`}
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
	<Relation did={node.did} handle={node.handle} hrefFor={pageOf} />
	<dl class="nx-facts">
		<Fact k="{cap(words.did)} by" v="{fmt(got.size)} of {fmt(view.ids.length - 1)} here" />
		<Fact k={words.gave} v={unread ? 'Not read' : `${fmt(gave.size)} here`} />
		<Fact k="Got" v={describeKinds(kindTotals(ix, selected, 'in'), ties.values)} />
		{#if !unread}
			<Fact k="Gave" v={describeKinds(kindTotals(ix, selected, 'out'), ties.values)} />
		{/if}
		<Fact k="Both ways" v="{fmt(both)} {both === 1 ? 'account' : 'accounts'}" />
		<Fact k="Not {many}" v="{fmt(strangers)} of those they share a tie with" />
		<Fact k={cap(many)} v={fmt(view.degree[selected])} />
		<Fact k="Community" v={communityName(levels, level, view.cluster[selected])} />
		<CrownFacts did={node.did} />
	</dl>
	{#if unread}
		<p class="nx-hint">
			Their own records could not be read (their PDS did not answer), so only what others gave them
			is counted.
		</p>
	{/if}
	{#each short as s (s.kind)}
		<p class="nx-hint">
			They made more than 50,000 {KIND_WORDS[s.kind].many} in the window, so theirs are counted only back
			to {day(s.since)}.
		</p>
	{/each}
	<div class="nx-links">
		<button type="button" onclick={() => onLocate(selected)}>
			<Icon name="locate" size={13} /> Find on the map
		</button>
		<a href={resolve('/directory/[account]', { account: slug })}>Their page here</a>
		<a href={repoUrl(node.did)}>Their repo</a>
		<OpenInLink did={node.did} chooser="{uid}-apps" />
	</div>
	<ClientChooser id="{uid}-apps" />

	{#if reached.size > 0 && view.clusters.length > 1}
		<Section title="Where the accounts they {words.verb} are">
			<CommunitySpread
				{view}
				{members}
				among={reached}
				own={view.cluster[selected]}
				fine={level > 0}
				{colorBy}
				{clusterColor}
			/>
		</Section>
	{/if}

	{#if !got.size && !gave.size}
		<p class="nx-text">No {words.many} with anyone in this graph in the window.</p>
	{:else}
		<p class="nx-hint">Pick one to see what passed between the two.</p>
	{/if}
	{@render section(
		`${cap(words.did)} by ${fmt(got.size)}`,
		'in',
		rows.in,
		`the accounts that ${words.verb} them`
	)}
	{@render section(
		`${words.gave} ${fmt(gave.size)}`,
		'out',
		rows.out,
		`the accounts they ${words.verb}`
	)}
</aside>
