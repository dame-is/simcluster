<script lang="ts" module>
	/** Where someone who put the Bluesky offer away is remembered, in this browser. */
	const NOT_NOW = 'simcluster:bluesky-notes-offer';

	/** Shared by the panel and the page, so putting it away in one moves it in the other. */
	let notNow = $state(readNotNow());
	function readNotNow(): boolean {
		try {
			return localStorage.getItem(NOT_NOW) === 'no';
		} catch {
			return false;
		}
	}
	function putAway() {
		notNow = true;
		try {
			localStorage.setItem(NOT_NOW, 'no');
		} catch {
			// Put away for this visit.
		}
	}
</script>

<script lang="ts">
	import { resolve } from '$app/paths';
	import { access } from '#lib/atproto/access.svelte.ts';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { tick, untrack, type Snippet } from 'svelte';
	import { disconnected } from './disconnected.svelte.ts';
	import { shows, type Filter, type Note } from './notes.ts';
	import { notifications } from './notifications.svelte.ts';
	import NoteRow from './NoteRow.svelte';

	/**
	 * The notifications, newest first: announcements pinned at the top, then
	 * everything else, narrowed to `filter` (./notes.ts). The bell's panel
	 * shows the first few (`limit`); the Notifications page shows them all.
	 * For someone whose sign-in is from before every one could read their
	 * Bluesky notifications, an offer to show those as well: above the rest,
	 * so a long list doesn't bury it, until it is put away. Put away, it
	 * leaves the panel and goes to the foot of the page. Narrowed to Bluesky
	 * it is always above. Someone who has disconnected them
	 * (./disconnected.svelte.ts) has said no, so it is there for them only
	 * with the list narrowed to Bluesky, where there is nothing else to see.
	 *
	 * Someone signed in can dismiss an announcement, which takes it out of
	 * every list but the one of announcements. That one has no button for
	 * it, and nor does the list of someone signed out, which holds nothing
	 * else.
	 */
	let {
		limit,
		filter = 'all',
		compact = false,
		onpick,
		announcement
	}: {
		limit?: number;
		filter?: Filter;
		/** In the bell's panel: older announcements are left to the page, and the offer, once put away, isn't shown. */
		compact?: boolean;
		onpick?: () => void;
		/** Drawn under each announcement: the announcer's button to take it down. */
		announcement?: Snippet<[Note]>;
	} = $props();

	/** In the panel, announcements older than this give way to the rest, unless they are new. */
	const PINNED_MS = 14 * 86_400_000;

	const now = $derived(access());
	const announced = $derived(
		notifications.notes.filter(
			(n) =>
				n.source === 'announcement' &&
				shows(filter, n) &&
				// Narrowed to announcements, the panel shows them all.
				(!compact ||
					filter === 'announcements' ||
					notifications.isNew(n) ||
					n.at > Date.now() - PINNED_MS)
		)
	);
	const narrowed = $derived(
		notifications.notes.filter((n) => n.source !== 'announcement' && shows(filter, n))
	);
	const rest = $derived(
		limit === undefined ? narrowed : narrowed.slice(0, Math.max(0, limit - announced.length))
	);
	const more = $derived(limit !== undefined && narrowed.length > rest.length);

	const offer = $derived(
		account.status === 'in' &&
			(notifications.bluesky === 'ask' || notifications.bluesky === 'disconnected') &&
			filter !== 'announcements' &&
			// Not until it is known that they haven't disconnected them, on this device or another.
			(filter === 'bluesky' || (disconnected.known && !disconnected.yes))
	);
	const offerFirst = $derived(offer && (!notNow || filter === 'bluesky'));
	const offerLast = $derived(offer && !offerFirst && !compact);
	const dismissable = $derived(account.status === 'in' && filter !== 'announcements');
	let box = $state<HTMLElement>();
	/** Said to a screen reader, since the announcement, or the offer, just goes. */
	let said = $state('');
	const READING = 'Your Bluesky notifications are being read.';
	// It is not left to be come across once they have been.
	$effect(() => {
		if (notifications.bluesky !== 'loading' && untrack(() => said) === READING) said = '';
	});

	/** The button pressed goes with its announcement, so the focus moves to the next one's, or to the list. */
	async function dismiss(note: Note) {
		const at = announced.indexOf(note);
		notifications.dismiss(note);
		said = '';
		await tick();
		said = 'Dismissed. It stays in the list under Announcements.';
		const left = box?.querySelectorAll<HTMLElement>('.dismiss') ?? [];
		(left[Math.min(at, left.length - 1)] ?? box)?.focus({ preventScroll: true });
	}

	/**
	 * The offer goes once they are connected, button and all, so the focus moves to
	 * the list.
	 */
	async function connect() {
		notifications.connectBluesky();
		said = '';
		await tick();
		if (!offer) said = READING;
		if (!box?.contains(document.activeElement)) box?.focus({ preventScroll: true });
	}

	const waiting = $derived(
		(now.kind === 'member' && store.loading && (filter === 'all' || filter === 'simcluster')) ||
			(notifications.bluesky === 'loading' && filter !== 'announcements')
	);
</script>

{#snippet blueskyOffer(first: boolean)}
	<div class="offer">
		<p class="small">
			{#if disconnected.yes}
				<strong>Disconnected.</strong> The site doesn’t read your Bluesky notifications, or list them.
			{:else}
				<strong>Bluesky, too?</strong> See your Bluesky notifications here, with those from people in
				the cluster marked. The site only reads them: nothing is marked as read in your Bluesky app.
			{/if}
		</p>
		<div class="row">
			<button
				class="btn"
				data-size="small"
				data-kind="primary"
				type="button"
				disabled={account.busy}
				onclick={connect}
			>
				{notifications.bluesky === 'disconnected'
					? 'Connect again'
					: `Allow at ${account.server ?? 'your server'}`}
			</button>
			{#if first && filter !== 'bluesky'}
				<button class="btn" data-size="small" data-kind="quiet" type="button" onclick={putAway}>
					Not now
				</button>
			{/if}
		</div>
	</div>
{/snippet}

<div class="list" data-compact={compact || undefined} tabindex="-1" bind:this={box}>
	<p class="sr-only" role="status">{said}</p>
	{#if announced.length}
		<ul class="pinned" aria-label="Announcements">
			{#each announced as note (note.id)}
				<li>
					<NoteRow
						{note}
						fresh={notifications.isNew(note)}
						{onpick}
						ondismiss={dismissable ? () => void dismiss(note) : undefined}
					>
						{@render announcement?.(note)}
					</NoteRow>
				</li>
			{/each}
		</ul>
	{/if}

	{#if offerFirst}
		{@render blueskyOffer(true)}
	{/if}

	{#if rest.length}
		<ul class="notes" aria-label="Notifications">
			{#each rest as note (note.id)}
				<li><NoteRow {note} fresh={notifications.isNew(note)} {onpick} /></li>
			{/each}
		</ul>
	{:else if waiting}
		<div class="bones" aria-busy="true" aria-label="Looking for notifications">
			{#each [0, 1, 2] as i (i)}
				<div class="bone-row">
					<i class="bone" data-shape="disc" style:--bone-s="34px"></i>
					<span class="bone-lines">
						<i class="bone" style:--bone-w={['70%', '55%', '80%'][i]}></i>
						<i class="bone" style:--bone-w="30%"></i>
					</span>
				</div>
			{/each}
		</div>
	{:else if filter === 'announcements'}
		{#if !announced.length}
			<p class="empty small muted">No announcements right now.</p>
		{/if}
	{:else if filter === 'bluesky' && offerFirst}
		<!-- The offer above says what to do. -->
	{:else}
		<p class="empty small muted">
			{#if filter === 'bluesky'}
				{notifications.bluesky === 'live'
					? 'Nothing on Bluesky in the last 30 days.'
					: notifications.bluesky === 'error'
						? (notifications.blueskyError ?? 'Bluesky did not answer just now.')
						: 'Sign in to see your Bluesky notifications here.'}
			{:else if now.kind === 'member'}
				Nothing yet. Replies to you, votes in your polls, and what’s new in the rooms will show
				here.
			{:else if now.kind === 'out'}
				{announced.length ? '' : 'No announcements right now. '}Members also hear here about
				replies, votes and what’s new in the rooms.
			{:else if now.kind === 'outsider'}
				Once you’re a member of the group, replies to you and what’s new in the rooms will show
				here.
			{:else}
				Nothing to show yet.
			{/if}
		</p>
	{/if}

	{#if offerLast}
		{@render blueskyOffer(false)}
	{/if}

	{#if more}
		<a class="all btn" data-size="small" href={resolve('/notifications')} onclick={onpick}>
			See all notifications
		</a>
	{/if}
</div>

<style>
	.list {
		display: grid;
		gap: 10px;
	}

	/* It is only ever given the focus, once the button that had it has gone. */
	.list:focus {
		outline: none;
	}

	ul {
		display: grid;
		gap: 2px;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.pinned {
		gap: 8px;
	}

	.empty {
		padding: 8px 4px;
		line-height: 1.45;
	}

	.bones {
		display: grid;
		gap: 4px;
	}

	.bone-row {
		display: grid;
		grid-template-columns: 44px 1fr;
		gap: 10px;
		padding: 10px 8px;
	}

	.bone-lines {
		display: grid;
		gap: 8px;
		padding-top: 4px;
	}

	.offer {
		display: grid;
		gap: 10px;
		padding: 12px;
		background: var(--bg-secondary);
		border-radius: var(--radius-control);
	}

	.offer p {
		line-height: 1.45;
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}

	.all {
		justify-self: start;
	}
</style>
