<script lang="ts">
	import { resolve } from '$app/paths';
	import { access } from '#lib/atproto/access.svelte.ts';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { tick, type Snippet } from 'svelte';
	import { shows, type Filter, type Note } from './notes.ts';
	import { notifications } from './notifications.svelte.ts';
	import NoteRow from './NoteRow.svelte';

	/**
	 * The notifications, newest first: announcements pinned at the top, then
	 * everything else, narrowed to `filter` (./notes.ts). The bell's panel
	 * shows the first few (`limit`); the Notifications page shows them all.
	 *
	 * Someone signed in can dismiss an announcement, which leaves it in the
	 * list of announcements only. That one has no button for it, and nor does
	 * the list of someone signed out, which holds nothing else.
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
		/** In the bell's panel: older announcements are left to the page. */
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

	const dismissable = $derived(account.status === 'in' && filter !== 'announcements');
	let box = $state<HTMLElement>();
	/** Said to a screen reader, since the announcement just goes. */
	let said = $state('');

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

	const waiting = $derived(now.kind === 'member' && store.loading && filter === 'all');
</script>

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
	{:else}
		<p class="empty small muted">
			{#if now.kind === 'member'}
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

	.all {
		justify-self: start;
	}
</style>
