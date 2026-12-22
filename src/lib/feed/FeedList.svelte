<script lang="ts">
	import { onMount, tick, untrack } from 'svelte';
	import { resolve } from '$app/paths';
	import { account } from '#lib/atproto/account.svelte.ts';
	import {
		asksForPrivacy,
		profiles,
		shown,
		unread,
		wantProfiles
	} from '#lib/directory/profiles.svelte.ts';
	import { count } from '#lib/data/text.ts';
	import { EASE, PANEL, play } from '#lib/ui/motion.ts';
	import { feed } from './feed.svelte.ts';
	import { further } from './further.ts';
	import { labelChoices } from '#lib/labels/choices.svelte.ts';
	import { decide } from './moderation.ts';
	import PostCard from './PostCard.svelte';
	import { posts } from './posts.svelte.ts';
	import { shownAsRepost, toldAbove, type Item } from './timeline.ts';
	import type { PostView } from './types.ts';

	/**
	 * The timeline: the posts that are shown, read from the AppView a page at a
	 * time as the reader comes to them. At the end, the room reads further
	 * back, until Jetstream has nothing older or a few stretches in a row have
	 * brought nothing (further.ts).
	 *
	 * New posts wait above it, with a button. At the top of the page a few come
	 * straight in, read ahead so that each comes in whole rather than as a bone
	 * that grows. A burst waits with the button, and so does anything the
	 * replay brought late (feed.svelte.ts).
	 */

	/** How many posts are drawn at first, and how many more each time the reader nears the end. */
	const PAGE = 25;
	/** The most waiting posts that come straight in together, at the top of the page. */
	const FEW = 3;

	let limit = $state(PAGE);
	let end = $state<HTMLElement>();
	let list = $state<HTMLElement>();
	let rows = $state<HTMLElement>();
	/** While posts that came straight in are moving into place. */
	let taking = $state(false);

	const signedIn = $derived(account.status === 'in');

	/** Whether a post goes in the list: not one that is hidden, or that the person has chosen to leave out. */
	function inList(view: PostView): boolean {
		const says = decide(view, labelChoices.viewer);
		return !says.hide && !says.leaveOut;
	}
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

	/** What is drawn of it: a post shown above a newer reply to it is not shown again further down. */
	const lines = $derived.by(() => {
		const told = toldAbove(window_, (uri) => {
			const view = posts.views.get(uri);
			return !!view && inList(view);
		});
		return window_.filter((item) => !told.has(item.uri));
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

	const more = $derived(limit < feed.shown.length);
	const next = $derived(
		further({ more, status: feed.status, exhausted: feed.exhausted, empty: feed.empty })
	);

	// Nearing the end: draw more, and once all of it is drawn, read further back.
	$effect(() => {
		const sentinel = end;
		if (!sentinel || next === 'wait') return;
		// An observer speaks only when the end comes near or goes. It may still be near after more is
		// drawn, or after an earlier stretch arrives, so it is looked at afresh each time.
		void limit;
		void feed.since;
		const watcher = new IntersectionObserver(
			(entries) => {
				if (!entries.some((entry) => entry.isIntersecting)) return;
				if (next === 'draw') limit += PAGE;
				else feed.loadEarlier(true);
			},
			{ rootMargin: '800px 0px' }
		);
		watcher.observe(sentinel);
		return () => watcher.disconnect();
	});

	/** Whether an item can be drawn whole: its post, what it answers, and (signed out) who reposted it, all read. */
	function whole(item: Item): boolean {
		if (posts.views.get(item.uri) === undefined) return false;
		if (item.parent && posts.views.get(item.parent) === undefined) return false;
		return signedIn || !shownAsRepost(item) || !item.reposters.some((r) => unread(r.did));
	}

	// What is waiting is read ahead, so it can be drawn whole when it comes in. At the top of the
	// page it comes straight in, once it can be: a few posts at a time, and only what is new.
	$effect(() => {
		const waiting = feed.fresh;
		if (!waiting.length || !ready) return;
		const ahead = waiting.slice(0, PAGE);
		untrack(() => {
			posts.want(ahead.flatMap((item) => (item.parent ? [item.uri, item.parent] : [item.uri])));
			wantProfiles(ahead.flatMap((item) => item.reposters.map((r) => r.did)));
		});
		if (feed.status !== 'live' || !feed.atTop || !feed.visible || feed.late || taking) return;
		if (waiting.length > FEW || !waiting.every(whole)) return;
		untrack(() => void takeIn());
	});

	/**
	 * Take in what is waiting: the list moves down by as much as the new
	 * posts take, and they fade in over it as it goes.
	 */
	async function takeIn() {
		taking = true;
		const first = rows?.firstElementChild ?? null;
		const before = first?.getBoundingClientRect().top ?? 0;
		feed.showFresh();
		await tick();
		const shift = first?.isConnected ? first.getBoundingClientRect().top - before : 0;
		if (rows && first && shift > 0) {
			const timing = { duration: PANEL, easing: EASE.move };
			const move = play(
				rows,
				[{ transform: `translateY(${-shift}px)` }, { transform: 'none' }],
				timing
			);
			for (let row = rows.firstElementChild; row && row !== first; row = row.nextElementSibling) {
				// Held in its place while the list moves under it, and coming down the last little way.
				play(row, [{ transform: `translateY(${shift - 12}px)` }, { transform: 'none' }], timing);
				play(row, [{ opacity: 0 }, { opacity: 1 }], {
					duration: PANEL,
					delay: PANEL / 3,
					easing: EASE.soft,
					fill: 'backwards'
				});
			}
			await move?.finished.catch(() => undefined);
		}
		taking = false;
	}

	function onscroll() {
		const top = window.scrollY < 120;
		if (top !== feed.atTop) feed.atTop = top;
	}

	// The page may have moved since the list was last here. A frame later, because going back puts
	// the page where it was only after the list is drawn.
	onMount(() => {
		const frame = requestAnimationFrame(onscroll);
		return () => cancelAnimationFrame(frame);
	});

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
	<span class="reposted">
		<span class="said">Reposted by</span>
		{#each who.slice(0, 2) as r, i (r.did)}
			{const member = $derived(feed.member(r.did))}
			{const name = $derived(
				shown(profiles.get(r.did))?.displayName?.trim() || member?.handle || 'someone'
			)}
			<!-- The spaces are for reading aloud: on the screen the gap between the parts makes them. -->
			{#if i > 0 && who.length === 2}{' '}<span class="said">and</span>{/if}{' '}<span class="who">
				<a
					href={member ? resolve('/directory/[account]', { account: member.slug }) : undefined}
					title={name}
				>
					{name}
				</a>{#if i === 0 && who.length > 2}<span class="said">,</span>{/if}
			</span>
		{/each}
		{#if who.length > 2}{' '}<span class="said">and {count(who.length - 2, 'other')}</span>{/if}
	</span>
{/snippet}

<div class="feed" bind:this={list}>
	{#if feed.status === 'trouble' && !feed.directory}
		<div class="catching card" role="status"><p>{feed.problem}</p></div>
	{:else if feed.status === 'catching-up' || (feed.status === 'trouble' && !feed.cut)}
		<div class="catching card" aria-live="polite">
			<p>
				{feed.status === 'trouble'
					? 'Jetstream can’t be reached just now. Trying again…'
					: 'Catching up on the last half hour of the simcluster’s posts…'}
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

		<ol class="posts" bind:this={rows}>
			{#each lines as item (item.uri)}
				{const view = $derived(posts.views.get(item.uri))}
				{const asRepost = $derived(shownAsRepost(item))}
				{const who = $derived(asRepost ? reposters(item) : [])}
				{#if view === undefined}
					<li class="waiting card" aria-hidden="true"><i></i><i></i><i></i></li>
				{:else if view && inList(view) && (!asRepost || who.length)}
					{const parent = $derived(
						!asRepost && item.parent ? posts.views.get(item.parent) : undefined
					)}
					{#snippet line()}{@render reposted(item)}{/snippet}
					<li>
						{#if parent && inList(parent)}
							<PostCard view={parent} variant="parent" threaded />
						{/if}
						<PostCard {view} context={asRepost ? line : undefined} />
					</li>
				{/if}
			{/each}
		</ol>

		<div class="end" bind:this={end}>
			{#if more}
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
				<button class="btn" data-size="small" type="button" onclick={() => feed.loadEarlier()}>
					Try again
				</button>
			{:else if feed.shown.length}
				<button class="btn" data-size="small" type="button" onclick={() => feed.loadEarlier()}>
					Read further back
				</button>
			{/if}
		</div>
	{/if}
</div>

<style>
	/*
	 * One column, never wider than the room: a line that doesn't wrap (who
	 * reposted a post) is cut short rather than widening the page.
	 */
	.feed {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 12px;
		align-content: start;
		scroll-margin-top: calc(var(--room-top) + 16px);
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
		top: calc(var(--room-top) + 10px);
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
		grid-template-columns: minmax(0, 1fr);
		gap: 10px;
	}

	.posts > li {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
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

	/*
	 * Who reposted a post, on one line over it: a name too long for the line
	 * is cut short, and the words around the names always show.
	 */
	.reposted {
		display: flex;
		flex: 1 1 auto;
		column-gap: 1ch;
		min-width: 0;
		white-space: nowrap;
	}

	.said {
		flex: none;
	}

	.who {
		display: flex;
		min-width: 0;
	}

	.who a {
		overflow: hidden;
		min-width: 0;
		text-overflow: ellipsis;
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
