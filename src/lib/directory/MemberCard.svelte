<script lang="ts" module>
	export { bones };
</script>

<script lang="ts">
	import { resolve } from '$app/paths';
	import { prefersReducedMotion } from 'svelte/motion';
	import { fade } from 'svelte/transition';
	import Avatar from './Avatar.svelte';
	import { communityColor } from './load.ts';
	import { TIER_NAME, type Directory, type Member } from './members.ts';
	import { profiles, shown, unread } from './profiles.svelte.ts';

	/**
	 * One account as a row that opens its page: picture, name, handle, and
	 * where it sits in the cluster.
	 *
	 * The handle and the place come from the graph file, so they are there
	 * from the start. The name and the picture are read from Bluesky by
	 * whoever lists the cards (wantProfiles), and are bones until they arrive.
	 */
	let { directory, member }: { directory: Directory; member: Member } = $props();

	const profile = $derived(shown(profiles.get(member.did)));
	const name = $derived(profile?.displayName?.trim() || member.handle);
	const pending = $derived(unread(member.did));
	/** About as wide as a name: most are near the length of the handle's first word. */
	const guess = $derived(Math.min(11, Math.max(4, member.handle.split('.')[0].length * 0.62)));
</script>

<!-- What stands in for a card when not even the list has been read. -->
{#snippet bones()}
	<div class="member">
		<i class="bone" data-shape="disc" style:--bone-s="44px"></i>
		<span class="who">
			<strong><i class="bone" style:--bone-w="58%"></i></strong>
			<span class="handle mono"><i class="bone" style:--bone-w="76%"></i></span>
			<span class="where mono"><i class="bone" style:--bone-w="9em"></i></span>
		</span>
	</div>
{/snippet}

<a class="member" href={resolve('/directory/[account]', { account: member.slug })}>
	<Avatar did={member.did} {name} src={profile?.avatar} size={44} {pending} />
	<span class="who">
		{#if pending}
			<strong><i class="bone" style:--bone-w="{guess}em" aria-hidden="true"></i></strong>
		{:else}
			<strong in:fade={{ duration: prefersReducedMotion.current ? 0 : 220 }}>{name}</strong>
		{/if}
		<span class="handle mono">@{member.handle}</span>
		<span class="where mono">
			<i class="tier" data-tier={member.tier} aria-hidden="true"></i>
			{TIER_NAME[member.tier]}
			{#if member.community}
				<span class="dot" aria-hidden="true">·</span>
				<span class="community" style:--c={communityColor(directory, member.community)}>
					<span class="sr-only">community</span>
					{member.community}
				</span>
			{/if}
			<span class="dot" aria-hidden="true">·</span>
			{member.mutuals}
			<span class="sr-only">mutuals here</span>
		</span>
	</span>
</a>

<style>
	.member {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: 12px;
		align-items: center;
		height: calc(var(--cell) * 2 - var(--u));
		padding: 0 12px;
		color: var(--text-primary);
		text-decoration: none;
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-medium);
		border-radius: var(--radius-card);
	}

	a.member:hover {
		border-color: var(--room);
	}

	.who {
		display: grid;
		min-width: 0;
		line-height: 1.25;
	}

	.who > * {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	strong {
		font-size: 0.98rem;
		font-weight: 650;
	}

	.handle {
		font-size: calc(0.8rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	.where {
		display: flex;
		gap: 5px;
		align-items: center;
		margin-top: 3px;
		font-size: calc(0.76rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	.tier {
		width: 8px;
		height: 8px;
		border: 1.5px solid var(--room);
		border-radius: 1px;
	}

	.tier[data-tier='simcluster'] {
		background: var(--room);
	}

	/* In its community's ink, deepened until small type reads in it. */
	.community {
		font-weight: 700;
		color: color-mix(in srgb, var(--c) var(--name-mix), var(--text-primary));
	}

	.dot {
		color: var(--text-faint);
	}
</style>
