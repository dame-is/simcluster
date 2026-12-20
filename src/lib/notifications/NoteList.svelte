<script lang="ts" module>
	/** Which notifications a list shows: all, those about you in the rooms, the rooms', or Bluesky's. */
	export type Filter = 'all' | 'you' | 'group' | 'bluesky';
</script>

<script lang="ts">
	import { resolve } from '$app/paths';
	import { access } from '#lib/atproto/access.svelte.ts';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import type { Snippet } from 'svelte';
	import type { Note } from './notes.ts';
	import { notifications } from './notifications.svelte.ts';
	import NoteRow from './NoteRow.svelte';

	/**
	 * The notifications, newest first: announcements pinned at the top, then
	 * everything else. The bell's panel shows the first few (`limit`); the
	 * Notifications page shows them all, and can narrow them (`filter`).
	 * Under them, for someone signed in who has not allowed it, an offer to
	 * show their Bluesky notifications from the cluster as well.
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
		/** In the bell's panel: older announcements are left to the page, and the offer can be put away. */
		compact?: boolean;
		onpick?: () => void;
		/** Drawn under each announcement: the announcer's button to take it down. */
		announcement?: Snippet<[Note]>;
	} = $props();

	/** In the panel, announcements older than this give way to the rest, unless they are new. */
	const PINNED_MS = 14 * 86_400_000;
	/** Where someone who put the Bluesky offer away is remembered, in this browser. */
	const NOT_NOW = 'simcluster:bluesky-notes-offer';

	const now = $derived(access());
	const announced = $derived(
		notifications.notes.filter(
			(n) =>
				n.source === 'announcement' &&
				(!compact || notifications.isNew(n) || n.at > Date.now() - PINNED_MS)
		)
	);
	const rest = $derived.by(() => {
		const list = notifications.notes.filter((n) => n.source !== 'announcement');
		const narrowed =
			filter === 'you'
				? list.filter((n) => n.personal && n.source === 'group')
				: filter === 'group'
					? list.filter((n) => n.source === 'group')
					: filter === 'bluesky'
						? list.filter((n) => n.source === 'bluesky')
						: list;
		return limit === undefined
			? narrowed
			: narrowed.slice(0, Math.max(0, limit - announced.length));
	});
	const more = $derived(
		limit !== undefined &&
			notifications.notes.filter((n) => n.source !== 'announcement').length > rest.length
	);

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

	const offer = $derived(
		account.status === 'in' &&
			notifications.bluesky === 'ask' &&
			(filter === 'all' || filter === 'bluesky') &&
			!(compact && notNow)
	);
	const waiting = $derived(
		(now.kind === 'member' && store.loading) ||
			(notifications.bluesky === 'loading' && filter !== 'group' && filter !== 'you')
	);
</script>

<div class="list" data-compact={compact || undefined}>
	{#if announced.length && filter === 'all'}
		<ul class="pinned" aria-label="Announcements">
			{#each announced as note (note.id)}
				<li>
					<NoteRow {note} fresh={notifications.isNew(note)} {onpick}>
						{@render announcement?.(note)}
					</NoteRow>
				</li>
			{/each}
		</ul>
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
	{:else}
		<p class="empty small muted">
			{#if filter === 'bluesky'}
				{notifications.bluesky === 'live'
					? 'Nothing from the cluster on Bluesky in the last 30 days.'
					: notifications.bluesky === 'error'
						? (notifications.blueskyError ?? 'Bluesky did not answer just now.')
						: account.status === 'in'
							? 'Allow it below to see likes, replies, mentions and follows from the cluster here.'
							: 'Sign in to see likes, replies, mentions and follows from the cluster here.'}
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

	{#if offer}
		<div class="offer">
			<p class="small">
				<strong>Bluesky, too?</strong> See likes, replies, mentions and follows from people in the cluster
				here. The site only reads them, and leaves your Bluesky app’s count as it is.
			</p>
			<div class="row">
				<button
					class="btn"
					data-size="small"
					data-kind="primary"
					type="button"
					disabled={account.busy}
					onclick={() => account.allowNotifying()}
				>
					Allow at {account.server ?? 'your server'}
				</button>
				{#if compact}
					<button class="btn" data-size="small" data-kind="quiet" type="button" onclick={putAway}>
						Not now
					</button>
				{/if}
			</div>
		</div>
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
