<script lang="ts">
	import { untrack } from 'svelte';
	import { page } from '$app/state';
	import { count } from '#lib/data/text.ts';
	import { communityColor, longDate } from './load.ts';
	import { cardLook, LOOKS } from './look.svelte.ts';
	import {
		filterMembers,
		TIER_NAME,
		type Directory,
		type Member,
		type Order,
		type Tier
	} from './members.ts';
	import People from './People.svelte';
	import { profiles, shown, wantProfiles } from './profiles.svelte.ts';

	/**
	 * Everyone in the directory, narrowed by a search, a label or a community.
	 * A community is one of the file's (A, B, C) or a finer one inside it, and
	 * the address can name one (`?community=A4b`), which is how a card's
	 * communities link here.
	 */
	let { directory }: { directory: Directory } = $props();

	// Read once, as the list opens: after that the buttons decide.
	const asked = untrack(() => {
		const name = page.url.searchParams.get('community') ?? '';
		return directory.groups.has(name) ? name : '';
	});

	let query = $state('');
	let tier = $state<Tier | 'all'>('all');
	let community = $state(asked);
	let order = $state<Order>('name');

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

	// Names and pictures for everyone listed, a few calls at a time.
	$effect(() => wantProfiles(directory.members.map((member) => member.did)));

	const nameOf = (member: Member) => shown(profiles.get(member.did))?.displayName;
	const list = $derived(
		filterMembers(directory.members, { query, tier, community, order }, nameOf)
	);

	const tiers = $derived(
		(['simcluster', 'simfriends'] as const).map((id) => ({
			id,
			size: directory.members.filter((member) => member.tier === id).length
		}))
	);
	const narrowed = $derived(query.trim() !== '' || tier !== 'all' || community !== '');

	function reset() {
		query = '';
		tier = 'all';
		community = '';
	}
</script>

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
			bind:value={query}
		/>
	</label>

	<div class="seg" role="group" aria-label="Label">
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

	{#if directory.communities.length > 1}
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
	{/if}

	<label class="order">
		<span class="sr-only">Order</span>
		<select class="field" bind:value={order}>
			<option value="name">Handle, A to Z</option>
			<option value="number">Number</option>
			<option value="mutuals">Most mutuals here</option>
		</select>
	</label>
</div>

<div class="under">
	<p class="tally mono" role="status">
		{#if narrowed}
			{count(list.length, 'account')} of {directory.members.length}
			<button class="link" type="button" onclick={reset}>Show everyone</button>
		{:else}
			{count(list.length, 'account')}, as labelled on {longDate(directory.gathered)}
		{/if}
	</p>
	<!-- Here while a drawing of the card is being chosen (look.svelte.ts). -->
	<div class="looks mono" role="group" aria-label="Card design">
		<span aria-hidden="true">Card</span>
		{#each LOOKS as look (look.id)}
			<button
				type="button"
				aria-pressed={cardLook.current === look.id}
				onclick={() => cardLook.set(look.id)}
			>
				{look.name}
			</button>
		{/each}
	</div>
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

	.under {
		display: flex;
		flex-wrap: wrap;
		column-gap: calc(var(--u) * 2);
		align-items: center;
		justify-content: space-between;
		min-height: var(--cell);
		font-size: calc(0.86rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	.tally {
		display: flex;
		gap: 12px;
		align-items: center;
		min-height: var(--cell);
	}

	.looks {
		display: flex;
		gap: 2px;
		align-items: center;
		min-height: var(--cell);
	}

	.looks span {
		margin-right: 8px;
	}

	.looks button {
		min-height: 28px;
		padding: 0 9px;
		font: inherit;
		color: var(--text-secondary);
		cursor: pointer;
		background: none;
		border: var(--edge) solid transparent;
		border-radius: var(--radius-control);
	}

	.looks button:hover {
		border-color: var(--border-medium);
	}

	.looks button[aria-pressed='true'] {
		color: var(--accent-soft-fg);
		background: var(--accent-soft);
		border-color: var(--accent-soft-border);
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

		.order {
			margin-left: 0;
		}
	}
</style>
