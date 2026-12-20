<script lang="ts">
	import { resolve } from '$app/paths';
	import { count, hostOf, safeUrl } from '#lib/data/text.ts';
	import Crown from '#lib/landmarks/Crown.svelte';
	import { crownsOf, holdsRecord, reigns } from '#lib/landmarks/crowns.svelte.ts';
	import { fmt, shortDate } from '#lib/landmarks/format.ts';
	import { loadPeople } from '#lib/landmarks/live.ts';
	import type { Landmarked, PeopleFile } from '#lib/landmarks/people.ts';
	import { subColor, subroomById } from '#lib/rooms.ts';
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
	 * they sit in the cluster, read from the graph file.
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
			{#if chicken}
				<a
					class="crown pill"
					href={resolve('/landmarks/top-chicken')}
					style:--ink={subColor(subroomById('top-chicken'))}
				>
					<Crown size={12} />
					{crowned ? 'Reigning Top Chicken' : 'Top Chicken'}{chicken.crowns.length > 1
						? ` ×${chicken.crowns.length}`
						: ''}
				</a>
			{/if}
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

	<div class="side">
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

		{#if landmarked}
			<aside class="card place" aria-labelledby="landmarks-title">
				<h3 id="landmarks-title">In the Landmarks</h3>
				<dl class="facts">
					{#if chicken}
						<div>
							<dt>Top Chicken</dt>
							<dd>
								<a href={resolve('/landmarks/top-chicken')}>
									{crowned
										? chicken.crowns.length === 1
											? 'Once, reigning now'
											: `${chicken.crowns.length} times, reigning now`
										: chicken.crowns.length === 1
											? 'Once'
											: `${chicken.crowns.length} times`}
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
						{#if chicken.crowns.length > 1}
							<div>
								<dt>Last crowned</dt>
								<dd>{shortDate(chicken.last.at)}</dd>
							</div>
						{/if}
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
			</aside>
		{/if}
	</div>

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

	.side {
		display: grid;
		gap: 16px;
		align-content: start;
	}

	.place {
		display: grid;
		gap: 12px;
		padding: 20px;
	}

	.crown {
		gap: 5px;
		margin-top: 10px;
		font-weight: 700;
		text-decoration: none;
		color: color-mix(in srgb, var(--ink) var(--name-mix), var(--text-primary));
		border-color: color-mix(in srgb, var(--ink) 60%, var(--bg-elevated));
	}

	.crown:hover {
		background: color-mix(in srgb, var(--ink) 12%, var(--bg-elevated));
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
