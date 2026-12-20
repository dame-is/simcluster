<script lang="ts" module>
	import { display } from '#lib/ui/screen.svelte.ts';
	import People, { bones as peopleBones } from './People.svelte';

	export { bones };
</script>

<script lang="ts">
	import { untrack } from 'svelte';
	import { page } from '$app/state';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { client } from '#lib/clients/client.svelte.ts';
	import { FOLLOW_FILTERS, keptBy, type FollowFilter } from '#lib/relations/read.ts';
	import { relations } from '#lib/relations/relations.svelte.ts';
	import { count } from '#lib/data/text.ts';
	import DockTools from '#lib/ui/DockTools.svelte';
	import { fades } from '#lib/ui/fades.ts';
	import { communityColor, longDate } from './load.ts';
	import {
		filterMembers,
		TIER_NAME,
		type Directory,
		type Member,
		type Order,
		type Tier
	} from './members.ts';
	import { profiles, shown, wantProfiles } from './profiles.svelte.ts';

	/**
	 * Everyone in the directory, narrowed by a search, a label or a community.
	 * A community is one of the file's (A, B, C) or a finer one inside it, and
	 * the address can name one (`?community=A4b`), which is how a card's
	 * communities link here.
	 *
	 * In a wide window the search and the filters are a row over the list. On
	 * a phone the page keeps only the search field, at the top where the
	 * keyboard leaves it in view. The dock has a button that goes to it from
	 * anywhere down the list, and another that brings the filters up as a
	 * sheet.
	 */
	let { directory }: { directory: Directory } = $props();

	const uid = $props.id();
	let field = $state<HTMLInputElement>();

	// Read once, as the list opens: after that the buttons decide.
	const asked = untrack(() => {
		const name = page.url.searchParams.get('community') ?? '';
		return directory.groups.has(name) ? name : '';
	});

	let query = $state('');
	let tier = $state<Tier | 'all'>('all');
	let community = $state(asked);
	let order = $state<Order>('name');
	let follow = $state<FollowFilter>('all');

	const signedIn = $derived(account.status === 'in' && !!account.did);
	/** The filter by follows only means something to someone signed in. */
	const following = $derived(signedIn ? follow : 'all');

	/** The file's community a community sits in: A for A4b. */
	function letterOf(name: string): string {
		let at = directory.groups.get(name);
		while (at?.parent) at = directory.groups.get(at.parent);
		return at?.name ?? '';
	}
	const letter = $derived(letterOf(community));
	// The finer communities inside the letter picked, each under the one it was found in.
	const parts = $derived(
		[...directory.groups.values()]
			.filter((group) => group.level > 0 && letterOf(group.name) === letter)
			.sort((a, b) => a.name.localeCompare(b.name))
	);

	// How the person stands with everyone here, for the cards and the filter: 30 accounts a call.
	$effect(() => {
		if (signedIn) relations.want(directory.members.map((member) => member.did));
	});

	const nameOf = (member: Member) => shown(profiles.get(member.did))?.displayName;
	const relationOf = (member: Member) => relations.get(member.did);
	const list = $derived(
		filterMembers(
			directory.members,
			{ query, tier, community, order, follow: following },
			nameOf,
			relationOf
		)
	);

	// Names and pictures for everyone, a few calls at a time: the ones showing first, from the top.
	// The order is read once, as the list stands when it opens. Searching or sorting asks for nothing
	// again, so a read that failed is not tried again behind someone's back.
	$effect(() => {
		const showing = untrack(() => list);
		wantProfiles([...showing, ...directory.members].map((member) => member.did));
	});

	/**
	 * The labeler's starter pack, for following everyone with the simcluster
	 * label at once. In its own words it "follows the label" (228 accounts on
	 * 20 December 2026), so it has nobody labelled simfriends. Apps have no
	 * address for a starter pack, so client.link leaves it on bsky.app for now.
	 */
	const STARTER_PACK = 'https://bsky.app/starter-pack/mods.ver.ooo/3simcluster22';

	const FOLLOW_WORDS: Record<FollowFilter, string> = {
		all: 'Anyone',
		following: 'You follow',
		followers: 'Follow you',
		mutual: 'You follow each other',
		notFollowing: 'You don’t follow'
	};

	/** How many each filter by follows keeps, and how many accounts are still being read. */
	const followCounts = $derived.by(() => {
		const counts = Object.fromEntries(FOLLOW_FILTERS.map((f) => [f, 0])) as Record<
			FollowFilter,
			number
		>;
		let reading = 0;
		if (!signedIn) return { counts, reading };
		for (const member of directory.members) {
			if (member.did === account.did) continue;
			const relation = relations.get(member.did);
			if (!relation && !relations.failed(member.did)) reading++;
			for (const f of FOLLOW_FILTERS) if (keptBy(f, relation)) counts[f]++;
		}
		return { counts, reading };
	});

	const tiers = $derived(
		(['simcluster', 'simfriends'] as const).map((id) => ({
			id,
			size: directory.members.filter((member) => member.tier === id).length
		}))
	);
	const narrowed = $derived(
		query.trim() !== '' || tier !== 'all' || community !== '' || following !== 'all'
	);
	/** How many of the filters are narrowing the list, for the phone's button. */
	const filtering = $derived(
		(tier !== 'all' ? 1 : 0) + (community !== '' ? 1 : 0) + (following !== 'all' ? 1 : 0)
	);

	function toFind() {
		window.scrollTo({ top: 0 });
		field?.focus({ preventScroll: true });
	}

	function reset() {
		query = '';
		tier = 'all';
		community = '';
		follow = 'all';
	}
</script>

<!--
  What stands in for the page while the list is read: the search and the
  filters, the line that counts, and a window's worth of cards.
-->
{#snippet bones()}
	<div class="tools">
		<i class="bone find" data-shape="block"></i>
		{#if !display.phone}
			<i class="bone" data-shape="block" style:--bone-w="22em"></i>
			<i class="bone" data-shape="block" style:--bone-w="9.5em"></i>
			<i class="bone order" data-shape="block" style:--bone-w="11em"></i>
		{/if}
	</div>
	<p class="tally mono"><i class="bone" style:--bone-w="min(100%, 30em)"></i></p>
	{@render peopleBones(display.phone ? 6 : 16)}
{/snippet}

{#snippet labels()}
	<div class="seg labels" role="group" aria-label="Label">
		<button
			class="btn"
			data-size="small"
			type="button"
			aria-pressed={tier === 'all'}
			onclick={() => (tier = 'all')}
		>
			Everyone <span class="n mono">{directory.members.length}</span>
		</button>
		{#each tiers as t (t.id)}
			<button
				class="btn"
				data-size="small"
				type="button"
				aria-pressed={tier === t.id}
				onclick={() => (tier = t.id)}
			>
				{TIER_NAME[t.id]} <span class="n mono">{t.size}</span>
			</button>
		{/each}
	</div>
{/snippet}

{#snippet communities()}
	<div class="seg" role="group" aria-label="Community">
		{#each directory.communities as name (name)}
			<button
				class="btn letter"
				data-size="small"
				type="button"
				aria-pressed={letter === name}
				aria-label="Community {name}"
				title="Community {name}, as drawn on the map"
				style:--c={communityColor(directory, name)}
				onclick={() => (community = letter === name ? '' : name)}
			>
				<i aria-hidden="true"></i>{name}
			</button>
		{/each}
	</div>
	{#if letter && parts.length}
		<label class="part">
			<span class="sr-only">Part of community {letter}</span>
			<select class="field" bind:value={community}>
				<option value={letter}>All of {letter}</option>
				{#each parts as group (group.name)}
					<option value={group.name}>
						{group.level > 1 ? '\u00a0\u00a0\u00a0' : ''}{group.name} · {group.size}
					</option>
				{/each}
			</select>
		</label>
	{/if}
{/snippet}

{#snippet follows()}
	<div class="seg follows" role="group" aria-label="Who you follow, and who follows you">
		{#each FOLLOW_FILTERS as f (f)}
			{#if f !== 'all'}
				<button
					class="btn"
					data-size="small"
					type="button"
					aria-pressed={follow === f}
					onclick={() => (follow = follow === f ? 'all' : f)}
				>
					{FOLLOW_WORDS[f]}
					<span class="n mono">{followCounts.reading ? '…' : followCounts.counts[f]}</span>
				</button>
			{/if}
		{/each}
	</div>
{/snippet}

{#snippet ordering()}
	<label class="order">
		<span class="sr-only">Order</span>
		<select class="field" bind:value={order}>
			<option value="name">Handle, A to Z</option>
			<option value="number">Number</option>
			<option value="mutuals">Most mutuals here</option>
		</select>
	</label>
{/snippet}

<div class="tools">
	<label class="find">
		<span class="sr-only">Find someone by name or handle</span>
		<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
			<circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" stroke-width="1.5" />
			<path
				d="m10.5 10.5 3.5 3.5"
				stroke="currentColor"
				stroke-width="1.5"
				stroke-linecap="round"
			/>
		</svg>
		<input
			class="field"
			type="search"
			placeholder="Find someone by name or handle"
			bind:this={field}
			bind:value={query}
		/>
	</label>

	{#if !display.phone}
		{@render labels()}
		{#if directory.communities.length > 1}{@render communities()}{/if}
		{@render ordering()}
		{#if signedIn}{@render follows()}{/if}
	{/if}
</div>

{#if display.phone}
	<DockTools label="Directory tools">
		<button
			class="btn to-find"
			data-size="small"
			data-on={query.trim() ? '' : undefined}
			type="button"
			onclick={toFind}
		>
			<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
				<circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" stroke-width="1.5" />
				<path
					d="m10.5 10.5 3.5 3.5"
					stroke="currentColor"
					stroke-width="1.5"
					stroke-linecap="round"
				/>
			</svg>
			<span>{query.trim() ? `“${query.trim()}”` : 'Find someone'}</span>
		</button>
		<button
			class="btn to-filter"
			data-size="small"
			data-on={filtering ? '' : undefined}
			type="button"
			popovertarget="{uid}-filter"
		>
			<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
				<path
					d="M4 7h9M19 7h1M4 17h1M11 17h9"
					fill="none"
					stroke="currentColor"
					stroke-width="2"
					stroke-linecap="round"
				/>
				<circle cx="16" cy="7" r="2.5" fill="none" stroke="currentColor" stroke-width="2" />
				<circle cx="8" cy="17" r="2.5" fill="none" stroke="currentColor" stroke-width="2" />
			</svg>
			Filter
			{#if filtering}<span class="n mono">{filtering}</span>{/if}
		</button>
	</DockTools>

	<div id="{uid}-filter" class="rise filter" popover>
		<div class="filter-head rise-head">
			<h2>Filter and order</h2>
			<button
				class="btn"
				data-size="small"
				data-kind="quiet"
				type="button"
				popovertarget="{uid}-filter"
				popovertargetaction="hide"
			>
				Done
			</button>
		</div>
		<div class="rise-body filter-body" {@attach fades}>
			<h3>Label</h3>
			{@render labels()}
			{#if directory.communities.length > 1}
				<h3>Community, as drawn on the map</h3>
				{@render communities()}
			{/if}
			{#if signedIn}
				<h3>You and them</h3>
				{@render follows()}
			{/if}
			<h3>Order</h3>
			{@render ordering()}
		</div>
	</div>
{/if}

{#if account.status === 'in' && account.stale}
	<p class="again small">
		Following people from here needs a permission your sign-in doesn’t have yet.
		<button
			class="btn"
			type="button"
			data-size="small"
			disabled={account.busy}
			onclick={() => account.signInAgain()}
		>
			Sign in again
		</button>
	</p>
{:else if account.status === 'in' && account.following === 'no'}
	<p class="again small">
		Following and blocking from here are off for this sign-in.
		<button
			class="btn"
			type="button"
			data-size="small"
			disabled={account.busy}
			onclick={() => account.allowFollowing()}
		>
			{account.busy ? 'Opening…' : `Allow at ${account.server ?? 'your host'}`}
		</button>
	</p>
{/if}

<div class="tally-row mono">
	<p class="tally" role="status">
		{#if narrowed}
			{count(list.length, 'account')} of {directory.members.length}
			{#if following !== 'all' && followCounts.reading}
				<span>(still reading who follows whom: {followCounts.reading} to go)</span>
			{/if}
			<button class="link" type="button" onclick={reset}>Show everyone</button>
		{:else}
			{count(list.length, 'account')}, as labelled on {longDate(directory.gathered)}
		{/if}
	</p>
	<a class="link pack" href={client.link(STARTER_PACK)} rel="noopener noreferrer">
		Starter pack for everyone labelled simcluster
	</a>
</div>

{#if list.length}
	<People {directory} members={list} />
{:else}
	<p class="none">
		Nobody here matches that. Handles are as they were when the list was read, so someone who has
		changed theirs since is under the old one.
	</p>
{/if}

<style>
	.tools {
		display: flex;
		flex-wrap: wrap;
		gap: var(--u);
		align-items: center;
		min-height: calc(var(--cell) * 1);
	}

	.find {
		position: relative;
		flex: 1 1 calc(var(--cell) * 7);
		max-width: calc(var(--cell) * 11);
	}

	.find svg {
		position: absolute;
		top: 50%;
		left: 11px;
		color: var(--text-tertiary);
		transform: translateY(-50%);
		pointer-events: none;
	}

	.find input {
		padding-left: 34px;
	}

	.seg {
		display: flex;
		gap: 4px;
	}

	.n {
		font-size: calc(0.8rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	.btn[aria-pressed='true'] .n {
		color: inherit;
	}

	.letter i {
		width: 9px;
		height: 9px;
		background: var(--c);
		border-radius: 50%;
	}

	.order {
		margin-left: auto;
	}

	.order select,
	.part select {
		width: auto;
	}

	/* For someone signed in, a row of its own under the others. */
	.follows {
		flex: 1 1 100%;
		flex-wrap: wrap;
	}

	/*
	 * Every control in the row is one height. Left alone the compact buttons
	 * are 32px, a select 40px and a text field 42px, since a field's height
	 * comes from its line of type and its padding.
	 */
	.tools .btn,
	.tools .field {
		height: 40px;
		min-height: 0;
		padding-block: 0;
	}

	.again {
		display: flex;
		flex-wrap: wrap;
		gap: 8px 12px;
		align-items: center;
		margin-top: var(--u);
		color: var(--text-secondary);
	}

	.tally {
		display: flex;
		gap: 12px;
		align-items: center;
		height: var(--cell);
		font-size: calc(0.86rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	/* The count, and the starter pack at the far end: under it where the window is too narrow. */
	.tally-row {
		display: flex;
		flex-wrap: wrap;
		gap: 0 24px;
		align-items: center;
		justify-content: space-between;
		font-size: calc(0.86rem * var(--mono-scale));
	}

	/* A cell high, like the count, so the cards stay on the lines when it drops under it. */
	.pack {
		display: inline-flex;
		align-items: center;
		min-height: var(--cell);
	}

	.link {
		padding: 0;
		font: inherit;
		color: var(--text-accent);
		text-decoration: underline;
		text-underline-offset: 2px;
		cursor: pointer;
		background: none;
		border: 0;
	}

	.none {
		max-width: 60ch;
		color: var(--text-secondary);
	}

	@media (max-width: 760px) {
		.find {
			flex-basis: 100%;
			max-width: none;
		}

		/* The labels take a row of their own, and a second where one is too narrow. */
		.labels {
			flex: 1 1 100%;
			flex-wrap: wrap;
		}

		.labels .btn {
			flex: 1 1 auto;
			padding-inline: 6px;
		}

		.order {
			flex: 1 1 auto;
			margin-left: 0;
		}

		.order select,
		.part select {
			width: 100%;
		}

		.follows .btn {
			flex: 1 1 auto;
			padding-inline: 8px;
		}

		/* On the dock: a button with the look of the field it goes to, and one for the filters. */
		.to-find {
			flex: 1 1 0;
			justify-content: flex-start;
			min-width: 0;
			font-weight: 400;
			color: var(--text-tertiary);
		}

		.to-find span {
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}

		.to-find[data-on] {
			font-weight: 600;
			color: var(--text-primary);
		}

		.to-filter {
			flex: none;
		}

		.to-filter[data-on] {
			color: var(--accent-soft-fg);
			background: var(--accent-soft);
			border-color: var(--accent-soft-border);
		}

		.to-filter[data-on] .n {
			color: inherit;
		}

		.filter-body {
			display: grid;
			gap: 8px;
		}

		.filter-head {
			display: flex;
			align-items: center;
			justify-content: space-between;
			gap: 12px;
		}

		.filter h2 {
			font-size: 1.02rem;
		}

		.filter h3 {
			margin: 6px 0 0;
		}
	}
</style>
