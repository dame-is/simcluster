<script lang="ts">
	import { client } from '#lib/clients/client.svelte.ts';
	import { page } from '$app/state';
	import { clock } from '#lib/data/clock.svelte.ts';
	import { count, timeAgo } from '#lib/data/text.ts';
	import { wantProfiles } from '#lib/directory/profiles.svelte.ts';
	import { askers, isPerson, siteUrl, sites, weekly, type BiskFile, type Build } from './bisk.ts';
	import Columns from './Columns.svelte';
	import { loadMembers, type Members } from './directory.ts';
	import { dayMonth, fmt, profileLink, shortDate } from './format.ts';
	import type { Live } from './live.ts';
	import RoomBones from './RoomBones.svelte';
	import Who from './Who.svelte';
	import Skeleton from '#lib/ui/Skeleton.svelte';

	/**
	 * The BiskBot room: what the bot has built, newest first, every site it
	 * keeps with each change made to it, and who asks. `?site=` opens one
	 * site; `?who=` keeps the shelf to what one person asked for.
	 */
	let { file }: { file: Live<BiskFile> } = $props();

	let members = $state<Members>();
	loadMembers().then(
		(m) => (members = m),
		() => {}
	);

	const shipped = $derived(file.builds.filter((b) => b.s));
	const all = $derived(sites(file.builds));
	const people = $derived(askers(file, file.builds));
	const humans = $derived(people.filter((p) => isPerson(file.people[p.p])));
	const weeks = $derived(weekly(file.builds));
	/** The newest builds, one per site. */
	const latest = $derived.by(() => {
		const seen = new Set<string>();
		const out: Build[] = [];
		for (let i = shipped.length - 1; i >= 0 && out.length < 8; i--) {
			if (seen.has(shipped[i].s!)) continue;
			seen.add(shipped[i].s!);
			out.push(shipped[i]);
		}
		return out;
	});
	const firstBuild = $derived(shipped[0]);
	const thisWeek = $derived(shipped.filter((b) => b.t * 1000 > clock.now - 7 * 86_400_000).length);

	const query = $derived(page.url.searchParams);
	const siteName = $derived(query.get('site'));
	const site = $derived(siteName ? all.find((s) => s.name === siteName) : undefined);
	const who = $derived(query.get('who'));
	const whoIndex = $derived(who ? file.people.findIndex(([did]) => did === who) : -1);
	/** The address names what the file doesn't have, and the top-up may yet bring. */
	const early = $derived(file.live === null && (siteName ? !site : !!who && whoIndex < 0));

	let search = $state('');
	let order = $state<'recent' | 'most' | 'name'>('recent');
	const STEP = 48;
	let shown = $state(STEP);
	const shelf = $derived.by(() => {
		const q = search.trim().toLowerCase();
		let list = all;
		if (who) list = list.filter((s) => s.people.some((p) => file.people[p][0] === who));
		if (q)
			list = list.filter(
				(s) => s.name.includes(q) || s.builds.some((b) => b.n?.toLowerCase().includes(q))
			);
		if (order === 'most')
			list = [...list].sort((a, b) => b.builds.length - a.builds.length || b.last.t - a.last.t);
		if (order === 'name') list = [...list].sort((a, b) => a.name.localeCompare(b.name));
		return list;
	});

	let everyone = $state(false);
	const FIRST = 12;
	const listedPeople = $derived(everyone ? humans : humans.slice(0, FIRST));

	$effect(() => {
		wantProfiles([
			...latest.map((b) => file.people[b.p][0]),
			...listedPeople.map((p) => p.did),
			...(site ? site.people.map((p) => file.people[p][0]) : []),
			...(who ? [who] : [])
		]);
	});

	/** A tick under the chart where each month starts. */
	const ticks = $derived.by(() => {
		const out: { at: number; label: string }[] = [];
		let last = '';
		weeks.forEach(([week], i) => {
			const month = new Date(week).toISOString().slice(0, 7);
			if (month !== last && new Date(week).getUTCDate() <= 7)
				out.push({
					at: i,
					label: new Date(week).toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })
				});
			last = month;
		});
		return out;
	});

	const askLink = (b: Build) =>
		b.ask ? client.link(`https://bsky.app/profile/${file.people[b.p][0]}/post/${b.ask}`) : null;
	const OUTCOME: Record<string, string> = {
		partial: 'Partly done',
		incomplete: 'Not finished',
		too_big: 'Too big to build',
		no_build: 'Nothing built',
		reaction: 'A reply, nothing built',
		maintenance: 'Upkeep'
	};
	let previewing = $state<string | null>(null);
</script>

{#snippet asker(p: number, size = 24)}
	{#if isPerson(file.people[p])}
		<Who did={file.people[p][0]} handle={file.people[p][1]} {members} {size} />
	{:else}
		<span class="job">the bot’s own “{file.people[p][1]}” job</span>
	{/if}
{/snippet}

{#if site}
	<section class="site" aria-labelledby="site-title">
		<p class="small"><a href="?" data-sveltekit-replacestate>← All sites</a></p>
		<div class="site-head">
			<div>
				<h2 id="site-title" class="mono">{siteUrl(site.name).replace('https://', '')}</h2>
				<p class="small muted">
					First built {shortDate(site.first.t * 1000)}{site.builds.length > 1
						? `, changed ${count(site.builds.length - 1, 'time')} since, last ${timeAgo(site.last.t * 1000, clock.now)}`
						: ''}.
				</p>
			</div>
			<div class="actions">
				<a class="btn" data-kind="primary" href={siteUrl(site.name)} rel="noopener noreferrer">
					Visit the site
				</a>
				<button
					class="btn"
					type="button"
					aria-pressed={previewing === site.name}
					onclick={() => (previewing = previewing === site.name ? null : site.name)}
				>
					{previewing === site.name ? 'Close the preview' : 'Preview it here'}
				</button>
			</div>
		</div>
		{#if previewing === site.name}
			<!-- Sandboxed: the site's scripts run, but it can't reach this page, open windows or submit forms. -->
			<iframe
				class="preview"
				src={siteUrl(site.name)}
				title={siteUrl(site.name).replace('https://', '')}
				sandbox="allow-scripts"
				loading="lazy"
				referrerpolicy="no-referrer"
			></iframe>
		{/if}
		<div class="card panel changes">
			<h3>Every change, newest first</h3>
			<ol class="log">
				{#each [...site.builds].reverse() as build (build.r)}
					<li>
						<div class="log-head">
							<span class="mono when">{shortDate(build.t * 1000)}</span>
							{@render asker(build.p)}
							{#if build.d !== 'success'}<span class="pill">
									{OUTCOME[build.d] ?? build.d}
								</span>{/if}
						</div>
						{#if build.n}<p class="log-note">{build.n}</p>{/if}
						{#if askLink(build)}
							<a class="small" href={askLink(build)} rel="noopener noreferrer">
								The ask, on Bluesky
							</a>
						{/if}
					</li>
				{/each}
			</ol>
			<p class="small muted">Notes are the bot’s own, from its records.</p>
		</div>
	</section>
{:else if early}
	<Skeleton label="Reading the bot’s newest records…">
		{#snippet bones()}<RoomBones />{/snippet}
		{#snippet children()}{/snippet}
	</Skeleton>
{:else if siteName}
	<section>
		<h2 class="display">No site by that name</h2>
		<p class="muted">
			<span class="mono">{siteName}</span> is not among the sites the bot has built, as far as its
			records go. <a href="?">All sites</a>
		</p>
	</section>
{:else}
	<section class="intro prose">
		<p class="lede">
			<a href={profileLink('bisks.net')} rel="noopener noreferrer">rob</a> runs
			<a href={profileLink(file.bot)} rel="noopener noreferrer">@buildthis.bisks.net</a>. Tag it in
			a post with an idea and it builds a small website with an AI coding agent, puts it up at its
			own bisks.net address and replies with the link. Ask again in the same thread and it works on
			the same site.
		</p>
	</section>

	<dl class="tiles">
		<div class="tile">
			<dt>Sites</dt>
			<dd class="display">{fmt(all.length)}</dd>
		</div>
		<div class="tile">
			<dt>Builds shipped</dt>
			<dd class="display">{fmt(shipped.length)}</dd>
			<p class="small muted">{fmt(shipped.filter((b) => b.e).length)} of them changes to a site</p>
		</div>
		<div class="tile">
			<dt>People who asked</dt>
			<dd class="display">{fmt(humans.length)}</dd>
		</div>
		<div class="tile">
			<dt>In the last 7 days</dt>
			<dd class="display">{fmt(thisWeek)}</dd>
			<p class="small muted">builds shipped</p>
		</div>
	</dl>

	<section class="block" aria-labelledby="latest-title">
		<h3 id="latest-title">Just built</h3>
		<ol class="latest">
			{#each latest as build (build.r)}
				<li class="card">
					<div class="latest-head">
						<a class="mono name" href="?site={encodeURIComponent(build.s!)}">{build.s}</a>
						<span class="small muted">
							{build.e ? 'changed' : 'new'}
							{timeAgo(build.t * 1000, clock.now)}
						</span>
					</div>
					{#if build.n}<p class="small note">{build.n}</p>{/if}
					<div class="latest-foot">
						<span class="small muted">for</span>
						{@render asker(build.p, 22)}
					</div>
				</li>
			{/each}
		</ol>
	</section>

	<section class="block card panel" aria-labelledby="weeks-title">
		<h3 id="weeks-title">Builds shipped each week</h3>
		<Columns
			items={weeks}
			value={([, n]) => n}
			describe={([w, n]) => `Week of ${dayMonth(w)} · ${count(n, 'build')}`}
			label="Builds shipped each week, {weeks.length} weeks from {weeks[0]
				? dayMonth(weeks[0][0])
				: ''}."
			{ticks}
			height={160}
			unit="builds"
		/>
		{#if firstBuild}
			<p class="small muted">
				From the bot’s records, which start on {shortDate(firstBuild.t * 1000)}. The records for
				builds before mid-September were added afterwards, in one go.
			</p>
		{/if}
	</section>

	<section class="block" aria-labelledby="shelf-title">
		<div class="head">
			<h3 id="shelf-title">
				{#if whoIndex >= 0}
					What @{file.people[whoIndex][1]} asked for
				{:else}
					Every site
				{/if}
			</h3>
			<div class="filters">
				<label>
					<span class="sr-only">Find a site</span>
					<input
						class="field"
						type="search"
						placeholder="Find a site or a word"
						bind:value={search}
					/>
				</label>
				<label>
					<span class="sr-only">Order</span>
					<select class="field" bind:value={order}>
						<option value="recent">Latest work first</option>
						<option value="most">Most worked on</option>
						<option value="name">A to Z</option>
					</select>
				</label>
			</div>
		</div>
		{#if who}
			<p class="small"><a href="?" data-sveltekit-replacestate>Show everyone’s</a></p>
		{/if}
		<p class="small muted" aria-live="polite">{count(shelf.length, 'site')}</p>
		<ul class="shelf">
			{#each shelf.slice(0, shown) as s (s.name)}
				<li>
					<a class="spine" href="?site={encodeURIComponent(s.name)}">
						<span class="mono name">{s.name}</span>
						<span class="small muted">
							{shortDate(s.first.t * 1000)}{s.builds.length > 1
								? ` · ${count(s.builds.length, 'build')}`
								: ''}
						</span>
						{#if s.last.n}<span class="small note">{s.last.n}</span>{/if}
					</a>
				</li>
			{/each}
		</ul>
		{#if shelf.length > shown}
			<button class="btn" type="button" onclick={() => (shown += STEP)}>
				Show {Math.min(STEP, shelf.length - shown)} more
			</button>
		{/if}
	</section>

	<section class="block card panel askers" aria-labelledby="who-title">
		<h3 id="who-title">Who asks</h3>
		<ol class="ranked">
			{#each listedPeople as person, i (person.p)}
				<li>
					<span class="rank mono">{i + 1}</span>
					<Who did={person.did} handle={person.handle} {members} size={26} />
					<a class="small" href="?who={encodeURIComponent(person.did)}" data-sveltekit-replacestate>
						{count(person.sites, 'site')}
					</a>
					<span class="mono builds">{count(person.builds, 'build')}</span>
				</li>
			{/each}
		</ol>
		{#if humans.length > FIRST}
			<button class="btn" data-size="small" type="button" onclick={() => (everyone = !everyone)}>
				{everyone ? 'Show fewer' : `Show all ${humans.length}`}
			</button>
		{/if}
	</section>

	<section class="block card panel" aria-labelledby="about-title">
		<h3 id="about-title">From the bot’s records</h3>
		<p class="small muted prose">
			The bot keeps a public record of each request it acts on, in its own atproto repository. This
			room reads them{file.live ? ', the newest just now' : `, as of ${shortDate(file.gathered)}`},
			and keeps only what was built, for whom, when and the bot’s note on it: never the brief it
			works from. Its builds also go to a Bluesky feed,
			<a href="https://bsky.app/profile/buildthis.bisks.net/feed/shipped" rel="noopener noreferrer">
				buildthis shipped
			</a>.
		</p>
	</section>
{/if}

<style>
	.prose {
		max-width: 68ch;
	}

	.lede {
		font-size: 1.08rem;
	}

	.tiles {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(calc(var(--cell) * 5), 1fr));
		gap: var(--u);
		margin-top: var(--cell);
	}

	.tile {
		display: grid;
		align-content: start;
		gap: 2px;
		padding: 14px 16px;
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-medium);
		border-radius: var(--radius-card);
	}

	.tile dt {
		font-size: 0.86rem;
		color: var(--text-tertiary);
	}

	.tile dd {
		font-size: 1.9rem;
		line-height: 1.1;
	}

	.block {
		display: grid;
		gap: 14px;
		align-content: start;
		margin-top: var(--cell);
	}

	.head {
		display: flex;
		flex-wrap: wrap;
		gap: 12px 24px;
		align-items: end;
		justify-content: space-between;
	}

	.filters {
		display: flex;
		flex-wrap: wrap;
		gap: var(--u);
	}

	.filters input {
		width: min(100%, calc(var(--cell) * 8));
	}

	.latest {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(calc(var(--cell) * 6.5), 1fr));
		gap: var(--u);
	}

	.latest li {
		display: grid;
		align-content: start;
		gap: 8px;
		padding: 14px 16px;
		border-top: 3px solid var(--room);
	}

	.latest-head {
		display: flex;
		flex-wrap: wrap;
		gap: 2px 10px;
		align-items: baseline;
		justify-content: space-between;
	}

	.name {
		font-weight: 600;
		overflow-wrap: anywhere;
	}

	.note {
		color: var(--text-secondary);
		overflow-wrap: anywhere;
	}

	.latest-foot {
		display: flex;
		gap: 8px;
		align-items: center;
		min-width: 0;
		margin-top: auto;
	}

	.job {
		font-size: 0.88rem;
		color: var(--text-tertiary);
	}

	.shelf {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(calc(var(--cell) * 6.5), 1fr));
		gap: var(--u);
	}

	.spine {
		display: grid;
		align-content: start;
		gap: 4px;
		height: 100%;
		padding: 12px 14px;
		color: var(--text-primary);
		text-decoration: none;
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-medium);
		border-left: 4px solid var(--room);
		border-radius: var(--radius-card);
	}

	.spine:hover {
		border-color: var(--room);
	}

	.spine .note {
		display: -webkit-box;
		overflow: hidden;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 3;
		line-clamp: 3;
	}

	.askers {
		max-width: calc(var(--cell) * 16);
	}

	.ranked {
		display: grid;
	}

	.ranked li {
		display: grid;
		grid-template-columns: 2ch minmax(0, 1fr) auto 10ch;
		gap: 12px;
		align-items: center;
		min-height: 44px;
		border-top: 1px solid var(--border-subtle);
	}

	.rank,
	.builds {
		text-align: right;
	}

	.rank {
		color: var(--text-tertiary);
	}

	.builds {
		font-weight: 600;
	}

	.site {
		display: grid;
		gap: 16px;
	}

	.site-head {
		display: flex;
		flex-wrap: wrap;
		gap: 16px 24px;
		align-items: end;
		justify-content: space-between;
	}

	.site h2 {
		font-size: 1.4rem;
		overflow-wrap: anywhere;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--u);
	}

	.preview {
		width: 100%;
		height: min(70vh, 640px);
		background: #fff;
		border: var(--edge) solid var(--border-medium);
		border-radius: var(--radius-card);
	}

	.changes {
		display: grid;
		gap: 14px;
	}

	.log {
		display: grid;
	}

	.log li {
		display: grid;
		gap: 6px;
		padding: 12px 0;
		border-top: 1px solid var(--border-subtle);
	}

	.log-head {
		display: flex;
		flex-wrap: wrap;
		gap: 6px 14px;
		align-items: center;
	}

	.when {
		font-size: calc(0.86rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	.log-note {
		max-width: 70ch;
		overflow-wrap: anywhere;
	}
</style>
