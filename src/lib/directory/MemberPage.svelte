<script lang="ts">
	import { resolve } from '$app/paths';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { count, hostOf, safeUrl } from '#lib/data/text.ts';
	import BlockButton from '#lib/relations/BlockButton.svelte';
	import FollowButton from '#lib/relations/FollowButton.svelte';
	import RelationLine from '#lib/relations/RelationLine.svelte';
	import Avatar from './Avatar.svelte';
	import { communityColor, longDate } from './load.ts';
	import MemberCard from './MemberCard.svelte';
	import { blueskyUrl, mutualsOf, TIER_NAME, type Directory, type Member } from './members.ts';
	import {
		asksForPrivacy,
		failed,
		profiles,
		retryProfile,
		shown,
		wantProfiles
	} from './profiles.svelte.ts';

	/**
	 * One account's page: who they are on Bluesky, read live, beside where
	 * they sit in the cluster, read from the graph file. Someone signed in
	 * also sees how they and the account stand with each other, and can
	 * follow or block it.
	 */
	let { directory, member }: { directory: Directory; member: Member } = $props();

	/** How many mutuals are listed before "Show all". */
	const FIRST = 12;

	const mutuals = $derived(mutualsOf(directory, member));
	let all = $state(false);
	const listed = $derived(all ? mutuals : mutuals.slice(0, FIRST));

	$effect(() => wantProfiles([member.did, ...listed.map((m) => m.did)]));

	const raw = $derived(profiles.get(member.did));
	const profile = $derived(shown(raw));
	const name = $derived(profile?.displayName?.trim() || member.handle);
	const links = $derived(
		(profile?.links ?? [])
			.map((link) => ({ url: safeUrl(link.url), title: link.title?.trim() }))
			.filter((link): link is { url: string; title: string | undefined } => !!link.url)
	);

	/** A page here for someone the person knows in common with this account, if they have one. */
	const pageOf = (did: string) => {
		const other = directory.members.find((m) => m.did === did);
		return other ? resolve('/directory/[account]', { account: other.slug }) : undefined;
	};

	const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
	const since = $derived(
		profile?.createdAt
			? new Date(profile.createdAt).toLocaleDateString('en-US', { year: 'numeric', month: 'long' })
			: ''
	);
</script>

<div class="page">
	<article class="card who">
		<Avatar did={member.did} {name} src={profile?.avatar} size={96} small={false} />
		<div class="id">
			<h2 class="display">{name}</h2>
			<p class="handle mono">
				@{profile?.handle ?? member.handle}{#if profile?.pronouns}<span class="pronouns">
						{profile.pronouns}
					</span>{/if}
			</p>
			{#if profile && profile.handle !== member.handle}
				<p class="small muted">
					Listed here as @{member.handle}, the handle they had when the list was read.
				</p>
			{/if}
		</div>

		<div class="about">
			{#if raw === undefined && failed.has(member.did)}
				<p class="muted">
					Their Bluesky profile didn't load.
					<button class="link" type="button" onclick={() => retryProfile(member.did)}>
						Try again
					</button>
				</p>
			{:else if raw === undefined}
				<p class="muted">Reading their profile from Bluesky…</p>
			{:else if raw === null}
				<p class="muted">
					Bluesky has no profile for this account right now. It may have been deactivated or deleted
					since the list was read.
				</p>
			{:else if asksForPrivacy(raw)}
				<p class="muted">
					This account asks apps not to show its profile to people who are signed out, and profiles
					here are read the way a signed-out visitor sees them, so only its handle is shown.
				</p>
			{:else}
				{#if profile?.description?.trim()}
					<p class="bio">{profile.description.trim()}</p>
				{/if}
				<dl class="counts">
					<div>
						<dt>Followers</dt>
						<dd class="mono">{compact.format(profile?.followersCount ?? 0)}</dd>
					</div>
					<div>
						<dt>Following</dt>
						<dd class="mono">{compact.format(profile?.followsCount ?? 0)}</dd>
					</div>
					<div>
						<dt>Posts</dt>
						<dd class="mono">{compact.format(profile?.postsCount ?? 0)}</dd>
					</div>
					{#if since}<div>
							<dt>On Bluesky since</dt>
							<dd class="mono">{since}</dd>
						</div>{/if}
				</dl>
			{/if}
		</div>

		<div class="mine">
			<RelationLine did={member.did} hrefFor={pageOf} />
		</div>

		<div class="out">
			<FollowButton did={member.did} handle={member.handle} small={false} />
			<BlockButton did={member.did} handle={member.handle} small={false} />
			<!-- The filled button is Follow, for someone who can; for anyone else it is this. -->
			<a
				class="btn"
				data-kind={account.status === 'in' && account.did !== member.did ? undefined : 'primary'}
				href={blueskyUrl(member)}
				rel="noopener noreferrer"
			>
				Open on Bluesky
				<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
					<path d="M6 3h7v7M13 3 4 12" fill="none" stroke="currentColor" stroke-width="1.6" />
				</svg>
			</a>
			<a class="btn" href={resolve(`/map?account=${encodeURIComponent(member.slug)}`)}>
				Find on the map
			</a>
		</div>

		{#if links.length}
			<div class="links">
				<h3>Their links</h3>
				<ul>
					{#each links as link (link.url)}
						<li>
							<a href={link.url} rel="noopener noreferrer nofollow">
								{link.title || hostOf(link.url)}
							</a>
							{#if link.title}<span class="mono host">{hostOf(link.url)}</span>{/if}
						</li>
					{/each}
				</ul>
			</div>
		{/if}
	</article>

	<aside class="card place">
		<h3>In the cluster</h3>
		<dl class="facts">
			<div>
				<dt>Label</dt>
				<dd>
					<i class="tier" data-tier={member.tier} aria-hidden="true"></i>
					{TIER_NAME[member.tier]}
				</dd>
			</div>
			{#if member.community}
				<div>
					<dt>Community</dt>
					<dd>
						<i
							class="dot"
							style:--c={communityColor(directory, member.community)}
							aria-hidden="true"
						></i>
						{member.community}
					</dd>
				</div>
			{/if}
			<div>
				<dt>Mutuals here</dt>
				<dd class="mono">{member.mutuals} of {directory.members.length - 1}</dd>
			</div>
			{#if member.hosting}
				<div>
					<dt>Hosted on</dt>
					<dd>{member.hosting}</dd>
				</div>
			{/if}
			{#each member.facts as [label, value] (label)}
				<div>
					<dt>{label}</dt>
					<dd>{value}</dd>
				</div>
			{/each}
		</dl>
		<p class="small muted">
			From the graph read on {longDate(directory.gathered)}. The label is given by the labeler
			<a href="https://bsky.app/profile/mods.ver.ooo" rel="noopener noreferrer">mods.ver.ooo</a>;
			the community is the one the map draws.
		</p>
	</aside>

	<section class="mutuals" aria-labelledby="mutuals-title">
		<h3 id="mutuals-title">
			{#if mutuals.length}
				{count(mutuals.length, 'mutual')} here, the best connected first
			{:else}
				No mutuals here
			{/if}
		</h3>
		{#if mutuals.length}
			<ul class="people">
				{#each listed as other (other.did)}
					<li><MemberCard {directory} member={other} /></li>
				{/each}
			</ul>
			{#if mutuals.length > FIRST}
				<button class="btn" data-size="small" type="button" onclick={() => (all = !all)}>
					{all ? 'Show fewer' : `Show all ${mutuals.length}`}
				</button>
			{/if}
		{:else}
			<p class="muted">
				Nobody else in the list both follows this account and is followed back by it.
			</p>
		{/if}
	</section>
</div>

<style>
	.page {
		display: grid;
		grid-template-columns: minmax(0, 1fr) calc(var(--cell) * 9);
		gap: var(--cell);
		align-items: start;
	}

	.who {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: 20px 24px;
		padding: 24px;
	}

	.id {
		align-self: center;
		min-width: 0;
	}

	h2 {
		font-size: clamp(1.5rem, 4vw, 2.1rem);
		overflow-wrap: anywhere;
	}

	.handle {
		margin-top: 6px;
		font-size: calc(0.95rem * var(--mono-scale));
		color: var(--text-secondary);
		overflow-wrap: anywhere;
	}

	.pronouns {
		margin-left: 10px;
		color: var(--text-tertiary);
	}

	.about,
	.mine,
	.out,
	.links {
		grid-column: 1 / -1;
	}

	.mine:has(> :global(:empty)),
	.mine:empty {
		display: none;
	}

	.bio {
		max-width: 62ch;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}

	.counts {
		display: flex;
		flex-wrap: wrap;
		gap: 12px 32px;
		margin-top: 16px;
	}

	.counts dt {
		font-size: 0.82rem;
		color: var(--text-tertiary);
	}

	.counts dd {
		font-size: calc(1.15rem * var(--mono-scale));
		font-weight: 600;
	}

	.out {
		display: flex;
		flex-wrap: wrap;
		gap: var(--u);
		align-items: center;
	}

	.links {
		padding-top: 16px;
		border-top: 1px solid var(--border-subtle);
	}

	.links ul {
		display: grid;
		gap: 6px;
		margin-top: 8px;
	}

	.links li {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 10px;
		align-items: baseline;
	}

	.host {
		font-size: calc(0.8rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	.place {
		display: grid;
		gap: 12px;
		padding: 20px;
	}

	.facts {
		display: grid;
	}

	.facts > div {
		display: grid;
		grid-template-columns: minmax(0, 5fr) minmax(0, 6fr);
		gap: 12px;
		padding: 8px 0;
		border-top: 1px solid var(--border-subtle);
	}

	.facts dt {
		font-size: 0.88rem;
		color: var(--text-tertiary);
	}

	.facts dd {
		display: flex;
		gap: 7px;
		align-items: center;
		font-size: 0.92rem;
		font-weight: 600;
		overflow-wrap: anywhere;
	}

	.facts dd.mono {
		font-size: calc(0.92rem * var(--mono-scale));
	}

	.tier {
		flex: none;
		width: 9px;
		height: 9px;
		border: 1.5px solid var(--room);
		border-radius: 1px;
	}

	.tier[data-tier='simcluster'] {
		background: var(--room);
	}

	.dot {
		flex: none;
		width: 9px;
		height: 9px;
		background: var(--c);
		border-radius: 50%;
	}

	.mutuals {
		display: grid;
		grid-column: 1 / -1;
		gap: 12px;
		justify-items: start;
	}

	.people {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(calc(var(--cell) * 6), 1fr));
		gap: var(--u);
		width: 100%;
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

	@media (max-width: 900px) {
		.page {
			grid-template-columns: minmax(0, 1fr);
			gap: 16px;
		}

		.who {
			padding: 16px;
		}
	}
</style>
