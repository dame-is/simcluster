<script lang="ts">
	import { untrack } from 'svelte';
	import { resolve } from '$app/paths';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { asksForPrivacy, profiles, shown, wantProfiles } from '#lib/directory/profiles.svelte.ts';
	import { count } from '#lib/data/text.ts';
	import { feed } from './feed.svelte.ts';
	import { decide } from './moderation.ts';
	import PostCard from './PostCard.svelte';
	import { posts } from './posts.svelte.ts';
	import { shownAsRepost, type Item } from './timeline.ts';

	/**
	 * The timeline: the posts that are shown, read from the AppView a page at
	 * a time as the reader comes to them. New posts wait above it unless the
	 * page is at its top. At the end, the room reads further back, until
	 * Jetstream has nothing older.
	 */

	/** How many posts are drawn at first, and how many more each time the reader nears the end. */
	const PAGE = 25;

	let limit = $state(PAGE);
	let end = $state<HTMLElement>();
	let list = $state<HTMLElement>();

	const signedIn = $derived(account.status === 'in');
	const ready = $derived(account.status !== 'starting');

	/**
	 * Who reposted an item, as this visitor may see them: signed out, anyone
	 * who asks not to be shown to people who are signed out is left out, and
	 * so is anyone whose profile hasn't been read yet.
	 */
	function reposters(item: Item) {
		if (signedIn) return item.reposters;
		return item.reposters.filter((r) => {
			const profile = profiles.get(r.did);
			return profile !== undefined && !asksForPrivacy(profile);
		});
	}

	const window_ = $derived(feed.shown.slice(0, limit));

	/**
	 * Posts already drawn higher up, above a newer reply to them, are not
	 * drawn again as themselves further down. (A repost of one still is: it
	 * says something the reply doesn't.)
	 */
	const told = $derived.by(() => {
		const above = new Set<string>();
		const again = new Set<string>();
		for (const item of window_) {
			const repost = shownAsRepost(item);
			if (!repost && above.has(item.uri)) again.add(item.uri);
			if (!repost && item.parent) above.add(item.parent);
		}
		return again;
	});

	// The views for what is about to be drawn, and for the posts they answer.
	$effect(() => {
		if (!ready) return;
		const uris: string[] = [];
		const people: string[] = [];
		for (const item of window_) {
			uris.push(item.uri);
			if (item.parent) uris.push(item.parent);
			for (const r of item.reposters) people.push(r.did);
		}
		untrack(() => {
			posts.want(uris);
			wantProfiles(people);
		});
	});

	// Whatever is shown keeps its place when a repost comes in for it later.
	$effect(() => {
		void feed.shown;
		untrack(() => feed.pin());
	});

	// Nearing the end: draw more, and once all of it is drawn, read further back.
	$effect(() => {
		const sentinel = end;
		if (!sentinel) return;
		const watcher = new IntersectionObserver(
			(entries) => {
				if (!entries.some((entry) => entry.isIntersecting)) return;
				if (limit < feed.shown.length) limit += PAGE;
				else if (feed.status === 'live') feed.loadEarlier();
			},
			{ rootMargin: '800px 0px' }
		);
		watcher.observe(sentinel);
		return () => watcher.disconnect();
	});

	function onscroll() {
		const top = window.scrollY < 120;
		if (top !== feed.atTop) feed.atTop = top;
	}

	function showFresh() {
		feed.showFresh();
		limit = PAGE;
		list?.scrollIntoView({ block: 'start' });
		window.scrollTo({ top: 0 });
	}

	const since = $derived(feed.sinceLabel);
</script>

<svelte:window {onscroll} />

{#snippet reposted(item: Item)}
	{const who = $derived(reposters(item))}
	<svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true">
		<path
			d="M5 8V6.5h9.5M12 4l2.5 2.5L12 9M15 12v1.5H5.5M8 16l-2.5-2.5L8 11"
			fill="none"
			stroke="currentColor"
			stroke-width="1.6"
			stroke-linecap="round"
			stroke-linejoin="round"
		/>
	</svg>
	<span>
		Reposted by
		{#each who.slice(0, 2) as r, i (r.did)}
			{const member = $derived(feed.member(r.did))}
			{const name = $derived(
				shown(profiles.get(r.did))?.displayName?.trim() || member?.handle || 'someone'
			)}
			{#if i > 0}{who.length === 2 ? ' and ' : ', '}{/if}<a
				href={member ? resolve('/directory/[account]', { account: member.slug }) : undefined}
			>
				{name}
			</a>{/each}{#if who.length > 2}{' '}and {count(who.length - 2, 'other')}{/if}
	</span>
{/snippet}

<div class="feed" bind:this={list}>
	{#if feed.status === 'catching-up' || (feed.status === 'trouble' && !feed.cut)}
		<div class="catching card" aria-live="polite">
			<p>
				{feed.status === 'trouble'
					? 'Jetstream can’t be reached just now. Trying again…'
					: 'Catching up on the last hour of the simcluster’s posts…'}
			</p>
			<div
				class="bar"
				role="progressbar"
				aria-valuemin={0}
				aria-valuemax={100}
				aria-valuenow={Math.round(feed.progress * 100)}
			>
				<i style:width="{Math.round(feed.progress * 100)}%"></i>
			</div>
			<p class="small muted">
				Every post and repost from the {feed.directory?.members.length ?? ''} accounts in the Directory,
				replayed from the network, then live.
			</p>
		</div>
	{:else}
		{#if feed.fresh.length}
			<div class="fresh-row">
				<button
					class="btn fresh"
					data-kind="primary"
					data-size="small"
					type="button"
					onclick={showFresh}
				>
					<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
						<path
							d="M8 13V3M3.5 7.5 8 3l4.5 4.5"
							fill="none"
							stroke="currentColor"
							stroke-width="1.7"
						/>
					</svg>
					{count(feed.fresh.length, 'new post')}
				</button>
			</div>
		{/if}

		{#if !feed.shown.length}
			<div class="card empty">
				<p>
					Nothing {feed.tier !== 'all' || feed.community ? 'that fits what is chosen' : 'yet'} since {since}.
				</p>
				{#if !feed.exhausted}
					<button
						class="btn"
						data-size="small"
						type="button"
						disabled={!!feed.earlier}
						onclick={() => feed.loadEarlier()}
					>
						{feed.earlier ? 'Reading further back…' : 'Read further back'}
					</button>
				{/if}
			</div>
		{/if}

		<ol class="posts">
			{#each window_ as item (item.uri)}
				{const view = $derived(posts.views.get(item.uri))}
				{const asRepost = $derived(shownAsRepost(item))}
				{const who = $derived(asRepost ? reposters(item) : [])}
				{#if view === undefined}
					<li class="waiting card" aria-hidden="true"><i></i><i></i><i></i></li>
				{:else if view && !decide(view, signedIn).hide && (!asRepost || who.length)}
					{const parent = $derived(
						!asRepost && item.parent ? posts.views.get(item.parent) : undefined
					)}
					{#snippet line()}{@render reposted(item)}{/snippet}
					<li>
						{#if parent && !decide(parent, signedIn).hide}
							<PostCard view={parent} variant="parent" threaded />
						{/if}
						<PostCard {view} context={asRepost ? line : undefined} />
					</li>
				{/if}
			{/each}
		</ol>

		<div class="end" bind:this={end}>
			{#if limit < feed.shown.length}
				<span class="small muted">…</span>
			{:else if feed.earlier}
				<div
					class="bar small-bar"
					role="progressbar"
					aria-label="Reading further back"
					aria-valuemin={0}
					aria-valuemax={100}
					aria-valuenow={Math.round(feed.earlier.progress * 100)}
				>
					<i style:width="{Math.round(feed.earlier.progress * 100)}%"></i>
				</div>
				<p class="small muted">Reading the two hours before {since}…</p>
			{:else if feed.exhausted}
				<p class="small muted">
					That’s as far back as Jetstream keeps the network: about a day and a half. Older posts are
					on each account’s own page on Bluesky.
				</p>
			{:else if feed.problem}
				<p class="small muted">{feed.problem}</p>
			{:else if feed.shown.length}
				<button class="btn" data-size="small" type="button" onclick={() => feed.loadEarlier()}>
					Read further back
				</button>
			{/if}
		</div>
	{/if}
</div>

<style>
	.feed {
		display: grid;
		gap: 12px;
		align-content: start;
		scroll-margin-top: calc(var(--bar-h) + var(--inset-top) + 16px);
	}

	.catching {
		display: grid;
		gap: 12px;
		padding: 20px;
	}

	.bar {
		height: 6px;
		overflow: hidden;
		background: var(--bg-tertiary);
		border-radius: 3px;
	}

	.bar i {
		display: block;
		height: 100%;
		background: var(--room);
		border-radius: inherit;
		transition: width var(--motion-panel) var(--ease-soft);
	}

	.small-bar {
		width: calc(var(--cell) * 4);
		height: 4px;
	}

	.fresh-row {
		position: sticky;
		top: calc(var(--bar-h) + var(--inset-top) + 10px);
		z-index: 5;
		display: flex;
		justify-content: center;
		height: 0;
		overflow: visible;
	}

	.fresh {
		box-shadow: var(--shadow-pop);
	}

	.posts {
		display: grid;
		gap: 10px;
	}

	.posts > li {
		display: grid;
	}

	/* A parent and its reply read as one: no gap, one frame. */
	.posts > li > :global(.post[data-variant='parent']) {
		border-bottom: 0;
		border-radius: var(--radius-card) var(--radius-card) 0 0;
	}

	.posts > li > :global(.post[data-variant='parent'] + .post) {
		border-top: 1px dashed var(--border-subtle);
		border-radius: 0 0 var(--radius-card) var(--radius-card);
	}

	.waiting {
		display: grid;
		gap: 8px;
		padding: 18px 16px 18px 70px;
	}

	.waiting i {
		display: block;
		height: 10px;
		background: var(--bg-tertiary);
		border-radius: 2px;
		animation: breathe 1.4s var(--ease-soft) infinite alternate;
	}

	.waiting i:nth-child(1) {
		width: 30%;
	}

	.waiting i:nth-child(2) {
		width: 90%;
	}

	.waiting i:nth-child(3) {
		width: 65%;
	}

	@keyframes breathe {
		from {
			opacity: 0.55;
		}
		to {
			opacity: 1;
		}
	}

	.empty {
		display: grid;
		gap: 10px;
		justify-items: start;
		padding: 18px;
	}

	.end {
		display: grid;
		gap: 8px;
		justify-items: center;
		min-height: var(--cell);
		padding: 12px 0;
		text-align: center;
	}

	.end p {
		max-width: 52ch;
	}
</style>
