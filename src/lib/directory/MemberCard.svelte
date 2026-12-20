<script lang="ts" module>
	export { bones };
</script>

<script lang="ts">
	import { prefersReducedMotion } from 'svelte/motion';
	import { fade } from 'svelte/transition';
	import { resolve } from '$app/paths';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { group } from '#lib/atproto/group.svelte.ts';
	import FollowButton from '#lib/relations/FollowButton.svelte';
	import { standingWord } from '#lib/relations/read.ts';
	import { relations } from '#lib/relations/relations.svelte.ts';
	import CrownCount from '#lib/landmarks/CrownCount.svelte';
	import { crownsOf } from '#lib/landmarks/crowns.svelte.ts';
	import Logo from '#lib/ui/Logo.svelte';
	import Avatar from './Avatar.svelte';
	import Joined from './Joined.svelte';
	import { cardNumber, communityColor } from './load.ts';
	import type { Directory, Member } from './members.ts';
	import { profiles, shown, unread } from './profiles.svelte.ts';
	import Tier from './Tier.svelte';

	/**
	 * One account as a small card that opens its page, laid out the way the
	 * card on that page is: a strip along the top with the mark, lit where
	 * its community is, its number and the label it carries, then its
	 * picture, name and handle, and the communities it sits in, coarsest
	 * first, with its mutuals. Anyone who has been Top Chicken has a crown
	 * and the count beside their number. Where a member of the group is
	 * looking, a seal beside the number marks anyone who has joined it. For
	 * someone signed in, the last line starts with whether the account
	 * follows them, and a button beside the name follows it.
	 *
	 * Everything but the name and the picture comes from the graph file, so
	 * it is there from the start. Those two are Bluesky's, read by whoever
	 * lists the cards (wantProfiles), and are bones until they arrive.
	 */
	let { directory, member }: { directory: Directory; member: Member } = $props();

	const profile = $derived(shown(profiles.get(member.did)));
	const name = $derived(profile?.displayName?.trim() || member.handle);
	const chicken = $derived(crownsOf(member.did));
	const top = $derived(directory.communities.indexOf(member.community));

	const self = $derived(account.status === 'in' && account.did === member.did);
	/** On the group's member list, which only a member can see. */
	const joined = $derived(!!group.roster?.has(member.did));
	const relation = $derived(relations.get(member.did));
	/**
	 * A word about the two of them, first on the card's last line. The button
	 * says whether they follow the account; this says the other way, or a block.
	 */
	const tag = $derived(self ? 'You' : standingWord(relation));
	const error = $derived(relations.error(member.did));
	const pending = $derived(unread(member.did));
	/** About as wide as a name: most are near the length of the handle's first word. */
	const guess = $derived(Math.min(11, Math.max(4, member.handle.split('.')[0].length * 0.62)));
</script>

<!-- What stands in for a card when not even the list has been read. -->
{#snippet bones()}
	<div class="member">
		<span class="strip mono">
			<i class="bone" data-shape="disc" style:--bone-s="22px"></i>
			<i class="bone" style:--bone-w="4.5em"></i>
			<span class="carries"><i class="bone" style:--bone-w="6em"></i></span>
		</span>
		<span class="face">
			<i class="bone" data-shape="block" style:--bone-w="48px" style:--bone-h="48px"></i>
			<span class="who">
				<strong><i class="bone" style:--bone-w="58%"></i></strong>
				<span class="handle mono"><i class="bone" style:--bone-w="76%"></i></span>
				<span class="where mono"><i class="bone" style:--bone-w="9em"></i></span>
			</span>
		</span>
	</div>
{/snippet}

<div class="member" style:--c={communityColor(directory, member.community)}>
	<a class="open" href={resolve('/directory/[account]', { account: member.slug })}>
		<span class="strip mono">
			<Logo lit={top < 0 ? undefined : top} />
			<span class="no">
				<span class="k" aria-hidden="true">No.</span>
				<span class="sr-only">Number</span>
				{cardNumber(member.number)}
			</span>
			{#if joined}<Joined />{/if}
			{#if chicken}<CrownCount count={chicken.crowns.length} />{/if}
			<span class="carries"><Tier {directory} {member} /></span>
		</span>
		<span class="face">
			<Avatar did={member.did} {name} src={profile?.avatar} size={48} shape="photo" {pending} />
			<span class="who">
				{#if pending}
					<strong><i class="bone" style:--bone-w="{guess}em" aria-hidden="true"></i></strong>
				{:else}
					<strong in:fade={{ duration: prefersReducedMotion.current ? 0 : 220 }}>{name}</strong>
				{/if}
				<span class="handle mono">@{member.handle}</span>
				{#if error}
					<span class="where error" role="status">{error}</span>
				{:else}
					<span class="where mono">
						{#if tag}
							<span class="tag">{tag}</span>
							<span class="dot" aria-hidden="true">·</span>
						{/if}
						{#if member.path.length}
							<span class="path">
								<span class="sr-only">community</span>
								{#each member.path as step, at (step)}
									{#if at}<span class="in" aria-hidden="true">›</span>{/if}
									<span class={{ finest: at === member.path.length - 1 }}>{step}</span>
								{/each}
							</span>
							<span class="dot" aria-hidden="true">·</span>
						{/if}
						{member.mutuals}
						{member.mutuals === 1 ? 'mutual' : 'mutuals'}
					</span>
				{/if}
			</span>
		</span>
	</a>
	<span class="follow"><FollowButton did={member.did} handle={member.handle} compact /></span>
</div>

<style>
	/*
	 * The link takes the whole card; the follow button sits over it, in the
	 * second column of the lower row, which the link leaves empty. The card
	 * is a container, so the button can drop its word when the card is narrow.
	 */
	.member {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		grid-template-rows: auto minmax(0, 1fr);
		height: 100%;
		overflow: hidden;
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-medium);
		border-radius: var(--radius-card);
		container: card / inline-size;
	}

	.member:has(.open:hover) {
		border-color: var(--room);
	}

	.open {
		display: grid;
		grid-row: 1 / -1;
		grid-column: 1 / -1;
		grid-template-columns: subgrid;
		grid-template-rows: subgrid;
		color: var(--text-primary);
		text-decoration: none;
	}

	.open:focus-visible {
		outline-offset: -2px;
	}

	.follow {
		display: flex;
		grid-row: 2;
		grid-column: 2;
		align-items: center;
		padding-right: 12px;
	}

	.follow:empty {
		display: none;
	}

	/* The card's head: the mark, the number, and which label it carries. */
	.strip {
		display: flex;
		grid-column: 1 / -1;
		gap: 7px;
		align-items: center;
		height: 30px;
		padding: 0 12px 0 10px;
		font-size: calc(0.76rem * var(--mono-scale));
		color: var(--text-tertiary);
		background: var(--bg-secondary);
		border-bottom: var(--edge) solid var(--border-subtle);
		--logo-size: 22px;
	}

	.no {
		font-size: calc(0.84rem * var(--mono-scale));
		font-weight: 700;
		color: var(--text-primary);
	}

	.k {
		font-size: calc(0.76rem * var(--mono-scale));
		font-weight: 500;
		color: var(--text-tertiary);
	}

	.carries {
		margin-left: auto;
	}

	.face {
		display: grid;
		grid-column: 1;
		grid-template-columns: auto minmax(0, 1fr);
		gap: 12px;
		align-items: center;
		padding: 0 12px;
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
		align-items: baseline;
		margin-top: 4px;
		font-size: calc(0.76rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	.path {
		display: flex;
		gap: 4px;
		align-items: baseline;
		font-weight: 600;
		color: var(--text-secondary);
	}

	/* The finest community it sits in, in its community's ink, deepened until small type reads in it. */
	.finest {
		font-weight: 700;
		color: color-mix(in srgb, var(--c) var(--name-mix), var(--text-primary));
	}

	.in,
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
