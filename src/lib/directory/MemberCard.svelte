<script lang="ts">
	import { resolve } from '$app/paths';
	import Crown from '#lib/landmarks/Crown.svelte';
	import { crownsOf } from '#lib/landmarks/crowns.svelte.ts';
	import { subColor, subroomById } from '#lib/rooms.ts';
	import Avatar from './Avatar.svelte';
	import { communityColor } from './load.ts';
	import { TIER_NAME, type Directory, type Member } from './members.ts';
	import { profiles, shown } from './profiles.svelte.ts';

	/** One account as a row that opens its page: picture, name, handle, and where it sits in the cluster. */
	let { directory, member }: { directory: Directory; member: Member } = $props();

	const profile = $derived(shown(profiles.get(member.did)));
	const name = $derived(profile?.displayName?.trim() || member.handle);
	const chicken = $derived(crownsOf(member.did));
</script>

<a class="member" href={resolve('/directory/[account]', { account: member.slug })}>
	<Avatar did={member.did} {name} src={profile?.avatar} size={44} />
	<span class="who">
		<strong>{name}</strong>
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
			{#if chicken}
				<span class="dot" aria-hidden="true">·</span>
				<span
					class="chicken"
					style:--ink={subColor(subroomById('top-chicken'))}
					title="Top Chicken {chicken.crowns.length === 1
						? 'once'
						: `${chicken.crowns.length} times`}"
				>
					<Crown size={11} />{chicken.crowns.length}
					<span class="sr-only">
						{chicken.crowns.length === 1 ? 'time' : 'times'} Top Chicken
					</span>
				</span>
			{/if}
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

	.member:hover {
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

	/* In Top Chicken's own ink, deepened until small type reads in it. */
	.chicken {
		display: inline-flex;
		gap: 3px;
		align-items: center;
		font-weight: 700;
		color: color-mix(in srgb, var(--ink) var(--name-mix), var(--text-primary));
	}
</style>
