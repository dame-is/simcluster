<script lang="ts" module>
	import { display } from '#lib/ui/screen.svelte.ts';
	import MemberCard, { bones as cardBones } from './MemberCard.svelte';

	export { bones };
</script>

<script lang="ts">
	import { untrack } from 'svelte';
	import { count } from '#lib/data/text.ts';
	import DockTools from '#lib/ui/DockTools.svelte';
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

	let query = $state('');
	let tier = $state<Tier | 'all'>('all');
	let community = $state('');
	let order = $state<Order>('name');

	const nameOf = (member: Member) => shown(profiles.get(member.did))?.displayName;
	const list = $derived(
		filterMembers(directory.members, { query, tier, community, order }, nameOf)
	);

	// Names and pictures for everyone, a few calls at a time: the ones showing first, from the top.
	// The order is read once, as the list stands when it opens. Searching or sorting asks for nothing
	// again, so a read that failed is not tried again behind someone's back.
	$effect(() => {
		const showing = untrack(() => list);
		wantProfiles([...showing, ...directory.members].map((member) => member.did));
	});

	const tiers = $derived(
		(['simcluster', 'simfriends'] as const).map((id) => ({
			id,
			size: directory.members.filter((member) => member.tier === id).length
		}))
	);
	const narrowed = $derived(query.trim() !== '' || tier !== 'all' || community !== '');
	/** How many of the filters are narrowing the list, for the phone's button. */
	const filtering = $derived((tier !== 'all' ? 1 : 0) + (community !== '' ? 1 : 0));

	function toFind() {
		window.scrollTo({ top: 0 });
		field?.focus({ preventScroll: true });
	}

	function reset() {
		query = '';
		tier = 'all';
		community = '';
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
			<i class="bone" data-shape="block" style:--bone-w="22em" style:--bone-h="32px"></i>
			<i class="bone" data-shape="block" style:--bone-w="9.5em" style:--bone-h="32px"></i>
			<i class="bone order" data-shape="block" style:--bone-w="11em"></i>
		{/if}
	</div>
	<p class="tally mono"><i class="bone" style:--bone-w="min(100%, 30em)"></i></p>
	<ul class="people">
		{#each { length: display.phone ? 6 : 16 }, i (i)}
			<li>{@render cardBones()}</li>
		{/each}
	</ul>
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
		{#each directory.communities as letter (letter)}
			<button
				class="btn letter"
				data-size="small"
				type="button"
				aria-pressed={community === letter}
				aria-label="Community {letter}"
				title="Community {letter}, as drawn on the map"
				style:--c={communityColor(directory, letter)}
				onclick={() => (community = community === letter ? '' : letter)}
			>
				<i aria-hidden="true"></i>{letter}
			</button>
		{/each}
	</div>
{/snippet}

{#snippet ordering()}
	<label class="order">
		<span class="sr-only">Order</span>
		<select class="field" bind:value={order}>
			<option value="name">Handle, A to Z</option>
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
		<div class="filter-head">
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
		<h3>Label</h3>
		{@render labels()}
		{#if directory.communities.length > 1}
			<h3>Community, as drawn on the map</h3>
			{@render communities()}
		{/if}
		<h3>Order</h3>
		{@render ordering()}
	</div>
{/if}

<p class="tally mono" role="status">
	{#if narrowed}
		{count(list.length, 'account')} of {directory.members.length}
		<button class="link" type="button" onclick={reset}>Show everyone</button>
	{:else}
		{count(list.length, 'account')}, as labelled on {longDate(directory.gathered)}
	{/if}
</p>

{#if list.length}
	<ul class="people">
		{#each list as member (member.did)}
			<li><MemberCard {directory} {member} /></li>
		{/each}
	</ul>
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

	.order select {
		width: auto;
	}

	.tally {
		display: flex;
		gap: 12px;
		align-items: center;
		height: var(--cell);
		font-size: calc(0.86rem * var(--mono-scale));
		color: var(--text-tertiary);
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

	.people {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(calc(var(--cell) * 6), 1fr));
		gap: var(--u);
	}

	/* Rows far down the list are not laid out until they are near the window. */
	.people li {
		content-visibility: auto;
		contain-intrinsic-size: auto calc(var(--cell) * 2 - var(--u));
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

		.order select {
			width: 100%;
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

		.filter:popover-open {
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
