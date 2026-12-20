<script lang="ts" module>
	import MemberCard, { bones as cardBones } from './MemberCard.svelte';

	export { bones };
</script>

<script lang="ts">
	import { resolve } from '$app/paths';
	import { prefersReducedMotion } from 'svelte/motion';
	import { fade } from 'svelte/transition';
	import { count, hostOf, safeUrl } from '#lib/data/text.ts';
	import Skeleton from '#lib/ui/Skeleton.svelte';
	import Avatar from './Avatar.svelte';
	import { communityColor, longDate } from './load.ts';
	import { blueskyUrl, mutualsOf, TIER_NAME, type Directory, type Member } from './members.ts';
	import {
		asksForPrivacy,
		profiles,
		retryProfile,
		shown,
		unread,
		wantProfiles
	} from './profiles.svelte.ts';

	/**
	 * One account's page: who they are on Bluesky, read live, beside where
	 * they sit in the cluster, read from the graph file.
	 *
	 * The cluster's side is there as soon as the page is. Bluesky's side (the
	 * name, the picture, the bio and the counts) is bones until it is read.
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
			.filter((link): link is { url: string; title: string | undefined } => !!link.url)
	);

	const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
	const since = $derived(
		profile?.createdAt
			? new Date(profile.createdAt).toLocaleDateString('en-US', { year: 'numeric', month: 'long' })
			: ''
	);
</script>

<!-- What stands in for a bio and the counts under it. -->
{#snippet aboutBones()}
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
{/snippet}

<!-- What stands in for the whole page when not even the list has been read. -->
{#snippet bones()}
	<div class="page">
		<div class="card who">
			<i class="bone" data-shape="disc" style:--bone-s="96px"></i>
			<div class="id">
				<!-- svelte-ignore a11y_missing_content (a stand-in for a heading) -->
				<h2 class="display"><i class="bone" style:--bone-w="min(100%, 8em)"></i></h2>
				<p class="handle mono"><i class="bone" style:--bone-w="min(100%, 13em)"></i></p>
			</div>
			<div class="about">{@render aboutBones()}</div>
			<div class="out">
				<i class="bone" data-shape="block" style:--bone-w="10.5em"></i>
				<i class="bone" data-shape="block" style:--bone-w="8.5em"></i>
			</div>
		</div>

		<div class="card place">
			<!-- svelte-ignore a11y_missing_content (a stand-in for a heading) -->
			<h3><i class="bone" style:--bone-w="7em"></i></h3>
			<dl class="facts">
				{#each [[3, 5.5], [5.5, 2], [6.5, 4.5], [5, 7]] as [k, v], i (i)}
					<div>
						<dt><i class="bone" style:--bone-w="{k}em"></i></dt>
						<dd><i class="bone" style:--bone-w="{v}em"></i></dd>
					</div>
				{/each}
			</dl>
			<p class="small">
				<i class="bone"></i>
				<i class="bone"></i>
				<i class="bone" style:--bone-w="40%"></i>
			</p>
		</div>

		<div class="mutuals">
			<!-- svelte-ignore a11y_missing_content (a stand-in for a heading) -->
			<h3><i class="bone" style:--bone-w="18em"></i></h3>
			<ul class="people">
				{#each { length: 6 }, i (i)}
					<li>{@render cardBones()}</li>
				{/each}
			</ul>
		</div>
	</div>
{/snippet}

<div class="page">
	<article class="card who">
		<Avatar did={member.did} {name} src={profile?.avatar} size={96} small={false} {pending} />
		<div class="id">
			{#if pending}
				<!-- The handle is all that is known so far, so it is what a screen reader is given. -->
				<h2 class="display">
					<span class="sr-only">{member.handle}</span>
					<i class="bone" style:--bone-w="min(100%, 8em)" aria-hidden="true"></i>
				</h2>
			{:else}
				<h2 class="display" in:fade={{ duration: prefersReducedMotion.current ? 0 : 220 }}>
					{name}
				</h2>
			{/if}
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
			<Skeleton ready={!pending} label="Reading their profile from Bluesky…" bones={aboutBones}>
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
						This account asks apps not to show its profile to people who are signed out, and nobody
						signs in here, so only its handle is shown.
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
			</Skeleton>
		</div>

		<div class="out">
			<a class="btn" data-kind="primary" href={blueskyUrl(member)} rel="noopener noreferrer">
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
	.out,
	.links {
		grid-column: 1 / -1;
	}

	.bio {
		max-width: 62ch;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}

	/* Bones for a bio: the spaces between them are not part of anyone's words. */
	.bio.wait {
		white-space: normal;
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
