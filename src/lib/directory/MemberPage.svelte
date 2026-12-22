<script lang="ts" module>
	import IdCard, { bones as cardBones } from './IdCard.svelte';
	import People, { bones as peopleBones } from './People.svelte';

	export { bones };
</script>

<script lang="ts">
	import { resolve } from '$app/paths';
	import { account } from '#lib/atproto/account.svelte.ts';
	import ClientLink from '#lib/clients/ClientLink.svelte';
	import OpenIn from '#lib/clients/OpenIn.svelte';
	import { count, hostOf, safeUrl } from '#lib/data/text.ts';
	import { crownsOf, holdsRecord, reigns } from '#lib/landmarks/crowns.svelte.ts';
	import { fmt, shortDate } from '#lib/landmarks/format.ts';
	import { loadPeople } from '#lib/landmarks/live.ts';
	import type { Landmarked, PeopleFile } from '#lib/landmarks/people.ts';
	import BlockButton from '#lib/relations/BlockButton.svelte';
	import FollowButton from '#lib/relations/FollowButton.svelte';
	import RelationLine from '#lib/relations/RelationLine.svelte';
	import Skeleton from '#lib/ui/Skeleton.svelte';
	import { compactCount, longDate } from './load.ts';
	import { mutualsOf, type Directory, type Member } from './members.ts';
	import {
		asksForPrivacy,
		profiles,
		retryProfile,
		shown,
		unread,
		wantProfiles
	} from './profiles.svelte.ts';

	/**
	 * One account's page: its card, with what the graph file says about it,
	 * beside who they are on Bluesky, read live, and what the Landmarks know
	 * of them, and then their mutuals here. Someone signed in also sees how
	 * they and the account stand with each other, and can follow or block it.
	 *
	 * What the graph file says is there as soon as the page is. Bluesky's
	 * side (the name and the picture on the card, the bio and the counts
	 * beside it) is bones until it is read.
	 */
	let { directory, member }: { directory: Directory; member: Member } = $props();

	/** How many mutuals are listed before "Show all". */
	const FIRST = 12;

	const mutuals = $derived(mutualsOf(directory, member));
	let all = $state(false);
	const listed = $derived(all ? mutuals : mutuals.slice(0, FIRST));

	$effect(() => wantProfiles([member.did, ...listed.map((m) => m.did)]));

	const raw = $derived(profiles.get(member.did));
	const pending = $derived(unread(member.did));
	const profile = $derived(shown(raw));
	const name = $derived(profile?.displayName?.trim() || member.handle);
	const links = $derived(
		(profile?.links ?? [])
			.map((link) => ({ url: safeUrl(link.url), title: link.title?.trim() }))
			// Only whole addresses: a path alone would open a page of this site.
			.filter(
				(link): link is { url: string; title: string | undefined } =>
					!!link.url && !link.url.startsWith('/')
			)
	);

	/** A page here for someone the person knows in common with this account, if they have one. */
	const pageOf = (did: string) => {
		const other = directory.members.find((m) => m.did === did);
		return other ? resolve('/directory/[account]', { account: other.slug }) : undefined;
	};

	// What the Landmarks know of them: Top Chicken crowns (read live), pieces in the museum and BiskBot builds.
	const chicken = $derived(crownsOf(member.did));
	const crowned = $derived(reigns(member.did));
	let people = $state<PeopleFile>();
	loadPeople().then(
		(file) => (people = file),
		() => {}
	);
	const marks = $derived<Landmarked>(people?.accounts[member.did] ?? {});
	const landmarked = $derived(!!chicken || !!marks.m || !!marks.b);

	const since = $derived(
		profile?.createdAt
			? new Date(profile.createdAt).toLocaleDateString('en-US', { year: 'numeric', month: 'long' })
			: ''
	);
</script>

<!-- What stands in for a bio and the counts under it. -->
{#snippet aboutBones()}
	<div class="read">
		<p class="bio wait">
			<i class="bone"></i>
			<i class="bone" style:--bone-w="72%"></i>
		</p>
		<dl class="counts">
			{#each [4.4, 4.6, 2.6, 8.6] as w, i (i)}
				<div>
					<dt><i class="bone" style:--bone-w="{w}em"></i></dt>
					<dd class="mono"><i class="bone" style:--bone-w="2.4em"></i></dd>
				</div>
			{/each}
		</dl>
	</div>
{/snippet}

<!-- What stands in for the whole page when not even the list has been read. -->
{#snippet bones()}
	<div class="page">
		<div class="front">{@render cardBones()}</div>

		<div class="card about">
			<!-- svelte-ignore a11y_missing_content (a stand-in for a heading) -->
			<h3><i class="bone" style:--bone-w="6em"></i></h3>
			{@render aboutBones()}
			<div class="out">
				<i class="bone" data-shape="block" style:--bone-w="10.5em"></i>
				<i class="bone" data-shape="block" style:--bone-w="8.5em"></i>
			</div>
		</div>

		<p class="small source">
			<i class="bone"></i>
			<i class="bone"></i>
			<i class="bone" style:--bone-w="40%"></i>
		</p>

		<div class="mutuals">
			<!-- svelte-ignore a11y_missing_content (a stand-in for a heading) -->
			<h3><i class="bone" style:--bone-w="18em"></i></h3>
			{@render peopleBones(6)}
		</div>
	</div>
{/snippet}

<div class="page">
	<div class="front"><IdCard {directory} {member} {profile} {name} {pending} /></div>

	<div class="card about">
		<h3>On Bluesky</h3>
		{#if profile && profile.handle !== member.handle}
			<p class="small muted">
				Listed here as @{member.handle}, the handle they had when the list was read.
			</p>
		{/if}
		<Skeleton ready={!pending} label="Reading their profile from Bluesky…" bones={aboutBones}>
			<div class="read">
				{#if raw === undefined}
					<p class="muted">
						Their Bluesky profile didn't load.
						<button class="link" type="button" onclick={() => retryProfile(member.did)}>
							Try again
						</button>
					</p>
				{:else if raw === null}
					<p class="muted">
						Bluesky has no profile for this account right now. It may have been deactivated or
						deleted since the list was read.
					</p>
				{:else if asksForPrivacy(raw)}
					<p class="muted">
						This account asks apps not to show its profile to people who are signed out, and
						profiles here are read the way a signed-out visitor sees them, so only its handle is
						shown.
					</p>
				{:else}
					{#if profile?.description?.trim()}
						<p class="bio">{profile.description.trim()}</p>
					{/if}
					<dl class="counts">
						<div>
							<dt>Followers</dt>
							<dd class="mono">{compactCount(profile?.followersCount ?? 0)}</dd>
						</div>
						<div>
							<dt>Following</dt>
							<dd class="mono">{compactCount(profile?.followsCount ?? 0)}</dd>
						</div>
						<div>
							<dt>Posts</dt>
							<dd class="mono">{compactCount(profile?.postsCount ?? 0)}</dd>
						</div>
						{#if since}<div>
								<dt>On Bluesky since</dt>
								<dd class="mono">{since}</dd>
							</div>{/if}
					</dl>
				{/if}
			</div>
		</Skeleton>

		<div class="mine">
			<RelationLine did={member.did} hrefFor={pageOf} />
		</div>

		<div class="out">
			<FollowButton did={member.did} handle={member.handle} small={false} />
			<BlockButton did={member.did} handle={member.handle} small={false} />
			<!-- The filled button is Follow, for someone who can; for anyone else it is this. -->
			<OpenIn did={member.did} primary={account.status !== 'in' || account.did === member.did} />
			<a class="btn" href={resolve(`/map?account=${encodeURIComponent(member.slug)}`)}>
				Find on the map
			</a>
		</div>

		{#if links.length}
			<div class="links">
				<h3>Their links</h3>
				<ul>
					{#each links as link, i (i)}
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

		{#if landmarked}
			<section class="links" aria-labelledby="landmarks-title">
				<h3 id="landmarks-title">In the Landmarks</h3>
				<dl class="facts">
					{#if chicken}
						<div>
							<dt>Top Chicken</dt>
							<dd>
								<a href={resolve('/landmarks/top-chicken')}>
									{chicken.crowns.length === 1 ? 'Once' : `${chicken.crowns.length} times`}{crowned
										? ', reigning now'
										: ''}
								</a>
							</dd>
						</div>
						<div>
							<dt>Most-liked crown</dt>
							<dd>
								{fmt(chicken.best.likes)} likes, {shortDate(chicken.best.at)}{holdsRecord(
									member.did
								)
									? ': the record'
									: ''}
							</dd>
						</div>
						<div>
							<dt>{chicken.crowns.length === 1 ? 'Crowned' : 'Last crowned'}</dt>
							<dd>{shortDate(chicken.last.at)}</dd>
						</div>
					{/if}
					{#if marks.m}
						<div>
							<dt>In Norvid’s museum</dt>
							<dd>
								<a href={resolve(`/landmarks/museum?artist=${encodeURIComponent(member.did)}`)}>
									{count(marks.m, 'piece')}
								</a>
							</dd>
						</div>
					{/if}
					{#if marks.b}
						<div>
							<dt>Built by BiskBot</dt>
							<dd>
								<a href={resolve(`/landmarks/bisk?who=${encodeURIComponent(member.did)}`)}>
									{count(marks.s ?? 0, 'site')}, {count(marks.b, 'build')}
								</a>
							</dd>
						</div>
					{/if}
				</dl>
				<p class="small muted">
					Crowns from Top Chicken’s own posts{people
						? `; pieces and builds as of ${shortDate(people.gathered)}`
						: ''}.
				</p>
			</section>
		{/if}

		{#if member.facts.length}
			<div class="links">
				<h3>Where the account lives</h3>
				<dl class="facts">
					{#each member.facts as [label, value] (label)}
						<div>
							<dt>{label}</dt>
							<dd>{value}</dd>
						</div>
					{/each}
				</dl>
			</div>
		{/if}
	</div>

	<p class="small muted source">
		Drawn from the graph read on {longDate(directory.gathered)}. The label is the labeler
		<ClientLink href="https://bsky.app/profile/mods.ver.ooo">mods.ver.ooo</ClientLink>’s. The number
		is the account’s place in the saved list: the simcluster label first, then simfriends, each in
		the order of an identifier that is in effect random. It is a serial, not a rank, and it can
		change when the list is next read. The communities are the ones the
		<a href={resolve('/map?layer=links')}>map</a> finds from who is mutuals with whom. The finer ones
		are less settled, and the map says how firm each is.
	</p>

	<section class="mutuals" aria-labelledby="mutuals-title">
		<h3 id="mutuals-title">
			{#if mutuals.length}
				{count(mutuals.length, 'mutual')} here, the best connected first
			{:else}
				No mutuals here
			{/if}
		</h3>
		{#if mutuals.length}
			<People {directory} members={listed} />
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
	/* The card and its small print on the left, who they are on Bluesky beside both, their mutuals under all of it. */
	.page {
		display: grid;
		grid-template-columns: minmax(0, 17fr) minmax(0, 10fr);
		grid-template-areas:
			'front about'
			'source about'
			'mutuals mutuals';
		grid-template-rows: auto 1fr auto;
		gap: 16px var(--cell);
		align-items: start;
	}

	.front {
		grid-area: front;
	}

	.about {
		display: grid;
		grid-area: about;
		gap: 16px;
		padding: 20px;
	}

	/* What Bluesky says of them, spaced as the panel spaces everything else. */
	.read {
		display: grid;
		gap: 16px;
	}

	.bio {
		max-width: 62ch;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}

	.bio.wait {
		white-space: normal;
	}

	.counts {
		display: flex;
		flex-wrap: wrap;
		gap: 12px 28px;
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

	/* Nothing to say for someone signed out, so no gap for it either. */
	.mine:has(> :global(:empty)),
	.mine:empty {
		display: none;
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

	.facts {
		display: grid;
		margin-top: 4px;
	}

	.facts > div {
		display: grid;
		grid-template-columns: minmax(0, 5fr) minmax(0, 6fr);
		gap: 12px;
		padding: 7px 0;
		border-bottom: 1px solid var(--border-subtle);
	}

	.facts > div:last-child {
		border-bottom: 0;
	}

	.facts dt {
		font-size: 0.88rem;
		color: var(--text-tertiary);
	}

	.facts dd {
		font-size: 0.92rem;
		font-weight: 600;
		overflow-wrap: anywhere;
	}

	.source {
		grid-area: source;
	}

	.mutuals {
		display: grid;
		grid-area: mutuals;
		gap: 12px;
		justify-items: start;
		margin-top: var(--u);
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
			grid-template-areas:
				'front'
				'about'
				'source'
				'mutuals';
			grid-template-rows: none;
		}

		.about {
			padding: 16px;
		}
	}
</style>
