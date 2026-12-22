<script lang="ts">
	import { account } from '#lib/atproto/account.svelte.ts';
	import { thumb } from '#lib/ui/motion.ts';
	import type { Filter } from './notes.ts';
	import { notifications } from './notifications.svelte.ts';

	/**
	 * Which notifications to show: all, the simcluster's, Bluesky's, or
	 * announcements. The bell's panel and the Notifications page share the
	 * choice, and the browser remembers it. Someone signed out has only
	 * announcements, so it is not offered to them.
	 */
	let { compact = false }: { compact?: boolean } = $props();

	const CHOICES: { id: Filter; name: string; title: string }[] = [
		{ id: 'all', name: 'All', title: 'Everything' },
		{
			id: 'simcluster',
			name: 'simcluster',
			title: 'The rooms, announcements, and people in the cluster on Bluesky'
		},
		{ id: 'bluesky', name: 'Bluesky', title: 'All your Bluesky notifications' },
		{
			id: 'announcements',
			name: 'Announcements',
			title: 'Only announcements, and those you dismissed'
		}
	];
</script>

{#if account.status === 'in'}
	<div
		class="filter switch"
		data-compact={compact || undefined}
		role="group"
		aria-label="Which notifications"
		{@attach thumb}
	>
		{#each CHOICES as c (c.id)}
			<button
				class="btn"
				data-size="small"
				type="button"
				title={c.title}
				aria-pressed={notifications.filter === c.id}
				onclick={() => notifications.choose(c.id)}
			>
				{c.name}
			</button>
		{/each}
	</div>
{/if}

<style>
	.filter {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
		justify-self: start;
	}

	/* In the panel the four share one row, as far as it goes. */
	.filter[data-compact] .btn {
		padding-inline: 8px;
	}
</style>
