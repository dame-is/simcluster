<script lang="ts" module>
	export { bones };
</script>

<script lang="ts">
	import { prefersReducedMotion } from 'svelte/motion';
	import { fade } from 'svelte/transition';
	import { resolve } from '$app/paths';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { group } from '#lib/atproto/group.svelte.ts';
	import { count } from '#lib/data/text.ts';
	import CrownCount from '#lib/landmarks/CrownCount.svelte';
	import { crownsOf } from '#lib/landmarks/crowns.svelte.ts';
	import FollowButton from '#lib/relations/FollowButton.svelte';
	import { standingWord } from '#lib/relations/read.ts';
	import { relations } from '#lib/relations/relations.svelte.ts';
	import Logo from '#lib/ui/Logo.svelte';
	import Avatar from './Avatar.svelte';
	import Joined from './Joined.svelte';
	import { cardNumber, communityColor, compactCount } from './load.ts';
	import { hostedOn, type Directory, type Member } from './members.ts';
	import { asksForPrivacy, profiles, shown, unread } from './profiles.svelte.ts';
	import Tier from './Tier.svelte';

	/**
	 * One account as a fuller card, one to a row of the directory's list. Along
	 * the top is the small card's strip: the mark, lit where its community is,
	 * the number, the seal of anyone who has joined the group (for a member to
	 * see), any crowns, and the label, with how the account stands with
	 * someone signed in beside the label. Under it are the picture, the name,
	 * the handle and pronouns and the bio, and beside those a few facts: the
	 * communities it sits in, its mutuals here, what Bluesky counts for it, and
	 * where it lives.
	 *
	 * The name is the link to the account's page, and it reaches over the
	 * whole card, so a press anywhere but the follow button opens the page.
	 * A screen reader hears the name as the link, and the rest as text after it.
	 *
	 * Where the list is narrow (a phone), the bio takes a row of its own and
	 * the facts close up into one line under it. The width that decides this
	 * is the list's (a container named `people`), which is also what People
	 * sizes each row by, so the card and its row always agree.
	 */
	let { directory, member }: { directory: Directory; member: Member } = $props();

	const raw = $derived(profiles.get(member.did));
	const profile = $derived(shown(raw));
	const pending = $derived(unread(member.did));
	const name = $derived(profile?.displayName?.trim() || member.handle);
	const bio = $derived(profile?.description?.trim());
	const chicken = $derived(crownsOf(member.did));
	const top = $derived(directory.communities.indexOf(member.community));
	const host = $derived(hostedOn(member));

	const self = $derived(account.status === 'in' && account.did === member.did);
	/** On the group's member list, which only a member can see. */
	const joined = $derived(!!group.roster?.has(member.did));
	const tag = $derived(self ? 'You' : standingWord(relations.get(member.did)));
	const error = $derived(relations.error(member.did));

	/** In place of a bio, why there is none, when Bluesky gave no profile to show. */
	const absent = $derived(
		pending
			? null
			: raw === null
				? 'Bluesky has no profile for this account right now.'
				: raw === undefined
					? 'Their Bluesky profile didn’t load.'
					: asksForPrivacy(raw)
						? 'Asks apps not to show their profile to people who are signed out.'
						: null
	);

	/** About as wide as a name: most are near the length of the handle's first word. */
	const guess = $derived(Math.min(12, Math.max(4, member.handle.split('.')[0].length * 0.62)));

	const tally = (n: number, one: string) => `${compactCount(n)} ${n === 1 ? one : `${one}s`}`;
</script>

<!-- What stands in for a card when not even the list has been read. -->
{#snippet bones()}
	<div class="entry">
		<span class="strip mono">
			<i class="bone" data-shape="disc" style:--bone-s="22px"></i>
			<i class="bone" style:--bone-w="4.5em"></i>
			<span class="carries"><i class="bone" style:--bone-w="6em"></i></span>
		</span>
		<span class="body">
			<span class="pic">
				<i class="bone" data-shape="block" style:--bone-w="56px" style:--bone-h="56px"></i>
			</span>
			<span class="who">
				<span class="name"><i class="bone" style:--bone-w="9em"></i></span>
				<span class="handle mono"><i class="bone" style:--bone-w="12em"></i></span>
			</span>
			<span class="bio">
				<i class="bone"></i>
				<i class="bone" style:--bone-w="64%"></i>
			</span>
			<span class="facts mono">
				{#each [8, 7, 11, 10] as w, i (i)}<i class="bone" style:--bone-w="{w}em"></i>{/each}
			</span>
		</span>
	</div>
{/snippet}

<div class="entry" style:--c={communityColor(directory, member.community)}>
	<div class="strip mono">
		<Logo lit={top < 0 ? undefined : top} />
		<span class="no">
			<span class="k" aria-hidden="true">No.</span>
			<span class="sr-only">Number</span>
			{cardNumber(member.number)}
		</span>
		{#if joined}<Joined />{/if}
		{#if chicken}<CrownCount count={chicken.crowns.length} />{/if}
		<span class="carries">
			{#if tag}<span class="tag">{tag}</span><span class="dot" aria-hidden="true">·</span>{/if}
			<Tier {directory} {member} />
		</span>
	</div>

	<div class="body">
		<span class="pic">
			<Avatar did={member.did} {name} src={profile?.avatar} size={56} shape="photo" {pending} />
		</span>

		<div class="who">
			<p class="name">
				<a class="open" href={resolve('/directory/[account]', { account: member.slug })}>
					{#if pending}
						<span class="sr-only">{member.handle}</span>
						<i class="bone" style:--bone-w="{guess}em" aria-hidden="true"></i>
					{:else}
						<span in:fade={{ duration: prefersReducedMotion.current ? 0 : 220 }}>{name}</span>
					{/if}
				</a>
			</p>
			<p class="handle mono">
				@{member.handle}{#if profile?.pronouns}<span class="dot" aria-hidden="true">·</span><span
						class="pronouns"
					>
						{profile.pronouns}
					</span>{/if}
			</p>
		</div>

		{#if error}
			<p class="bio error" role="status">{error}</p>
		{:else if pending}
			<p class="bio" aria-hidden="true">
				<i class="bone"></i>
				<i class="bone" style:--bone-w="64%"></i>
			</p>
		{:else if bio}
			<p class="bio" in:fade={{ duration: prefersReducedMotion.current ? 0 : 220 }}>{bio}</p>
		{:else if absent}
			<p class="bio absent">{absent}</p>
		{/if}

		<ul class="facts mono">
			{#if member.path.length}
				<li class="path">
					<span class="sr-only">Community</span>
					{#each member.path as step, at (step)}
						{#if at}<span class="in" aria-hidden="true">›</span>{/if}<span
							class={{ finest: at === member.path.length - 1 }}
						>
							{step}
						</span>
					{/each}
				</li>
			{/if}
			<li>{count(member.mutuals, 'mutual')} here</li>
			{#if pending}
				<li aria-hidden="true"><i class="bone" style:--bone-w="11em"></i></li>
			{:else if profile}
				<li>
					{tally(profile.followersCount ?? 0, 'follower')} ·
					{tally(profile.postsCount ?? 0, 'post')}
				</li>
			{/if}
			{#if host}<li title={member.hosting}>Hosted on {host}</li>{/if}
		</ul>

		<span class="follow"><FollowButton did={member.did} handle={member.handle} compact /></span>
	</div>
</div>

<style>
	/*
	 * A strip along the top and a body under it. The card is a container
	 * named `card`, as the small card is, so the follow button can drop its
	 * word where the card is narrow.
	 */
	.entry {
		position: relative;
		display: grid;
		grid-template-rows: 30px minmax(0, 1fr);
		height: 100%;
		overflow: hidden;
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-medium);
		border-radius: var(--radius-card);
		container: card / inline-size;
	}

	.entry:has(.open:hover) {
		border-color: var(--room);
	}

	/* The card's head: the mark, the number, and which label it carries. */
	.strip {
		display: flex;
		gap: 7px;
		align-items: center;
		min-width: 0;
		padding: 0 12px 0 10px;
		font-size: calc(0.76rem * var(--mono-scale));
		color: var(--text-tertiary);
		white-space: nowrap;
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
		display: inline-flex;
		gap: 6px;
		align-items: baseline;
		margin-left: auto;
	}

	.tag {
		font-weight: 700;
		color: var(--text-primary);
	}

	.dot,
	.in {
		color: var(--text-faint);
	}

	/*
	 * In a wide list: the picture, the name over the bio, the facts, and the
	 * follow button, in four columns, centred in the card's height.
	 */
	.body {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) minmax(14em, 18em) auto;
		grid-template-areas:
			'pic who facts follow'
			'pic bio facts follow';
		gap: 4px 16px;
		align-content: center;
		align-items: center;
		min-height: 0;
		padding: 0 14px;
	}

	/* Without a follow button (signed out, or on your own card) its column closes up. */
	.body:has(.follow:empty) {
		grid-template-columns: auto minmax(0, 1fr) minmax(14em, 18em);
		grid-template-areas:
			'pic who facts'
			'pic bio facts';
	}

	.pic {
		display: flex;
		grid-area: pic;
		align-self: center;
	}

	.who {
		display: grid;
		grid-area: who;
		min-width: 0;
		line-height: 1.25;
	}

	.name {
		overflow: hidden;
		font-size: 0.98rem;
		font-weight: 650;
		color: var(--text-primary);
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.open {
		color: inherit;
		text-decoration: none;
	}

	/* The link reaches over the whole card. */
	.open::after {
		position: absolute;
		inset: 0;
		content: '';
	}

	.open:focus-visible {
		outline: none;
	}

	.open:focus-visible::after {
		outline: 2px solid var(--text-accent);
		outline-offset: -2px;
		border-radius: var(--radius-card);
	}

	.handle {
		overflow: hidden;
		font-size: calc(0.8rem * var(--mono-scale));
		color: var(--text-tertiary);
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.handle .dot {
		margin-inline: 5px;
	}

	.pronouns {
		color: var(--text-secondary);
	}

	/* Two lines of it, and the rest cut short. */
	.bio {
		display: -webkit-box;
		grid-area: bio;
		align-self: start;
		overflow: hidden;
		font-size: 0.86rem;
		line-height: 1.4;
		color: var(--text-secondary);
		overflow-wrap: anywhere;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
	}

	.bio .bone {
		display: block;
	}

	.absent {
		font-style: italic;
		color: var(--text-tertiary);
	}

	.error {
		font-size: 0.8rem;
		color: var(--danger);
	}

	.facts {
		display: grid;
		grid-area: facts;
		gap: 2px;
		align-self: center;
		min-width: 0;
		padding: 0;
		margin: 0;
		font-size: calc(0.8rem * var(--mono-scale));
		line-height: 1.5;
		color: var(--text-tertiary);
		list-style: none;
	}

	.facts > * {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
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

	/* Over the link that covers the card, so it can be pressed. */
	.follow {
		position: relative;
		z-index: 1;
		display: flex;
		grid-area: follow;
		align-items: center;
	}

	.follow:empty {
		display: none;
	}

	/*
	 * In a narrow list: the picture, the name and the follow button on one
	 * row, the bio under them in three lines, and the facts in one line at
	 * the foot.
	 */
	@container people (max-width: 640px) {
		.body,
		.body:has(.follow:empty) {
			grid-template-columns: auto minmax(0, 1fr) auto;
			grid-template-areas:
				'pic who follow'
				'bio bio bio'
				'facts facts facts';
			gap: 8px 12px;
			align-content: start;
			padding: 10px 12px;
		}

		.bio {
			-webkit-line-clamp: 3;
			line-clamp: 3;
		}

		.facts {
			display: block;
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}

		.facts > li,
		.facts > .path {
			display: inline;
		}

		/* Inline, the path loses the gaps its row gave it, so the arrows take their own. */
		.path .in {
			margin-inline: 4px;
		}

		.facts > li + li::before {
			margin-inline: 6px;
			color: var(--text-faint);
			content: '·';
			content: '·' / '';
		}

		.facts > .bone {
			display: inline-block;
		}

		.facts > .bone:not(:first-child) {
			display: none;
		}
	}
</style>
