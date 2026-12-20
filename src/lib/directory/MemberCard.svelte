<script lang="ts">
	import { resolve } from '$app/paths';
	import { account } from '#lib/atproto/account.svelte.ts';
	import FollowButton from '#lib/relations/FollowButton.svelte';
	import { relations } from '#lib/relations/relations.svelte.ts';
	import Avatar from './Avatar.svelte';
	import { communityColor } from './load.ts';
	import { TIER_NAME, type Directory, type Member } from './members.ts';
	import { profiles, shown } from './profiles.svelte.ts';

	/**
	 * One account as a row that opens its page: picture, name, handle, and
	 * where it sits in the cluster. For someone signed in, it also says
	 * whether the account follows them, and has a button to follow it.
	 */
	let { directory, member }: { directory: Directory; member: Member } = $props();

	const profile = $derived(shown(profiles.get(member.did)));
	const name = $derived(profile?.displayName?.trim() || member.handle);

	const self = $derived(account.status === 'in' && account.did === member.did);
	const relation = $derived(relations.get(member.did));
	/**
	 * A word about the two of them, first on the card's last line. The button
	 * says whether they follow the account; this says the other way, or a block.
	 */
	const tag = $derived(
		self
			? 'You'
			: relation?.blocking || relation?.blockingByList
				? 'Blocked'
				: relation?.blockedBy || relation?.blockedByList
					? 'Blocks you'
					: relation?.followedBy
						? 'Follows you'
						: null
	);
	const error = $derived(relations.error(member.did));
</script>

<div class="member">
	<a class="open" href={resolve('/directory/[account]', { account: member.slug })}>
		<Avatar did={member.did} {name} src={profile?.avatar} size={44} />
		<span class="who">
			<strong>{name}</strong>
			<span class="handle mono">@{member.handle}</span>
			{#if error}
				<span class="where error" role="status">{error}</span>
			{:else}
				<span class="where mono">
					{#if tag}
						<span class="tag">{tag}</span>
						<span class="dot" aria-hidden="true">·</span>
					{/if}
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
			{/if}
		</span>
	</a>
	<FollowButton did={member.did} handle={member.handle} compact />
</div>

<style>
	/* A container, so the follow button can drop its word when the card is narrow. */
	.member {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		align-items: center;
		height: calc(var(--cell) * 2 - var(--u));
		padding-right: 12px;
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-medium);
		border-radius: var(--radius-card);
		container: card / inline-size;
	}

	.member:has(.open:hover) {
		border-color: var(--room);
	}

	/* The link takes the card, all but the button. */
	.open {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: 12px;
		align-items: center;
		align-self: stretch;
		padding: 0 12px;
		color: var(--text-primary);
		text-decoration: none;
	}

	.open:focus-visible {
		outline-offset: -2px;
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
		flex: none;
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

	.tag {
		font-weight: 700;
		color: var(--text-primary);
	}

	.error {
		font-size: 0.78rem;
		line-height: 1.2;
		color: var(--danger);
		white-space: normal;
	}
</style>
