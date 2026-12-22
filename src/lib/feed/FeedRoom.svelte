<script lang="ts">
	import { onMount } from 'svelte';
	import { account } from '#lib/atproto/account.svelte.ts';
	import DockTools from '#lib/ui/DockTools.svelte';
	import { fades } from '#lib/ui/fades.ts';
	import { display } from '#lib/ui/screen.svelte.ts';
	import FeedChoose from './FeedChoose.svelte';
	import FeedList from './FeedList.svelte';
	import FeedSide from './FeedSide.svelte';
	import { feed } from './feed.svelte.ts';
	import Overlays from './Overlays.svelte';
	import { posts } from './posts.svelte.ts';
	import Thread from './Thread.svelte';

	/**
	 * The room's inside: the timeline with its side column, or one post's
	 * thread when the address names a post. The stream runs while the room is
	 * open and for a minute after, so a look at a thread and back doesn't
	 * start it again; while the tab is hidden it lets go of its sockets.
	 */
	let { post }: { post: string | null } = $props();

	const uid = $props.id();

	/** How many of the choices narrow the timeline, for the phone's button. */
	const choosing = $derived(
		(feed.tier !== 'all' ? 1 : 0) + (feed.community ? 1 : 0) + (feed.replies !== 'cluster' ? 1 : 0)
	);

	onMount(() => {
		feed.enter();
		const look = () => feed.seen(document.visibilityState === 'visible');
		document.addEventListener('visibilitychange', look);
		// The tab may have been opened out of sight.
		look();
		return () => {
			document.removeEventListener('visibilitychange', look);
			feed.leave();
		};
	});

	// Posts are read as whoever is signed in sees them, once it is known who that is,
	// unless their sign-in left liking out: then as anyone sees them. Before the effects of what is
	// inside, which read posts as soon as they run.
	$effect.pre(() => {
		if (account.status === 'starting') return;
		const session =
			account.session && !account.stale && account.reacting !== 'no' ? account.session : null;
		posts.seeAs(session ? account.did : null, session ? { session } : null);
	});
</script>

{#if post}
	<div class="room-feed" data-view="thread">
		<Thread uri={post} />
		{#if !display.phone}<FeedSide tools={false} />{/if}
	</div>
{:else}
	<div class="room-feed">
		<FeedList />
		{#if !display.phone}<FeedSide />{/if}
	</div>

	{#if display.phone}
		<DockTools label="Feed tools">
			<button
				class="btn to-filter"
				data-size="small"
				data-on={choosing ? '' : undefined}
				type="button"
				popovertarget="{uid}-filter"
			>
				<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
					<path
						d="M4 7h9M19 7h1M4 17h1M11 17h9"
						fill="none"
						stroke="currentColor"
						stroke-width="2"
						stroke-linecap="round"
					/>
					<circle cx="16" cy="7" r="2.5" fill="none" stroke="currentColor" stroke-width="2" />
					<circle cx="8" cy="17" r="2.5" fill="none" stroke="currentColor" stroke-width="2" />
				</svg>
				Filter
				{#if choosing}<span class="n mono">{choosing}</span>{/if}
			</button>
			<span class="state mono" data-state={feed.status}>
				<i aria-hidden="true"></i>
				{feed.status === 'live'
					? 'Live'
					: feed.status !== 'trouble'
						? 'Catching up'
						: feed.directory
							? 'Can’t reach Jetstream'
							: 'Not loaded'}
			</span>
		</DockTools>

		<div id="{uid}-filter" class="rise filter" popover>
			<div class="filter-head rise-head">
				<h2>What to show</h2>
				<button
					class="btn"
					data-size="small"
					data-kind="quiet"
					type="button"
					popovertarget="{uid}-filter"
					popovertargetaction="hide"
				>
					Done
				</button>
			</div>
			<div class="rise-body" {@attach fades}><FeedChoose headed /></div>
		</div>
	{/if}
{/if}

<Overlays />

<style>
	.room-feed {
		display: grid;
		grid-template-columns: minmax(0, 1fr) calc(var(--cell) * 9);
		gap: var(--cell);
		align-items: start;
	}

	.room-feed > :global(:first-child) {
		max-width: calc(var(--cell) * 18);
	}

	/* Beside the feed: it stays in view down a long scroll, and scrolls by itself in a short window. */
	.room-feed > :global(aside) {
		position: sticky;
		top: calc(var(--room-top) + var(--cell) / 2);
		max-height: calc(100dvh - var(--room-top) - var(--cell));
		margin: -4px;
		padding: 4px;
		overflow-y: auto;
	}

	@media (max-width: 760px) {
		.room-feed {
			grid-template-columns: minmax(0, 1fr);
		}
	}

	.to-filter {
		flex: none;
	}

	.to-filter[data-on] {
		color: var(--accent-soft-fg);
		background: var(--accent-soft);
		border-color: var(--accent-soft-border);
	}

	.n {
		font-size: calc(0.8rem * var(--mono-scale));
	}

	.state {
		display: inline-flex;
		gap: 7px;
		align-items: center;
		margin-left: auto;
		font-size: calc(0.8rem * var(--mono-scale));
		font-weight: 700;
		color: var(--text-secondary);
		text-transform: uppercase;
		letter-spacing: 0.06em;
	}

	.state i {
		width: 8px;
		height: 8px;
		background: var(--text-faint);
		border-radius: 50%;
	}

	.state[data-state='live'] i {
		background: var(--status-live);
	}

	.state[data-state='trouble'] i {
		background: var(--danger);
	}

	.filter-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
	}

	.filter h2 {
		font-size: 1.02rem;
	}
</style>
