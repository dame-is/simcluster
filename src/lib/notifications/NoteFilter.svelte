<script lang="ts">
	import { account } from '#lib/atproto/account.svelte.ts';
	import { thumb } from '#lib/ui/motion.ts';
	import type { Filter } from './notes.ts';
	import { notifications } from './notifications.svelte.ts';

	/**
	 * Which notifications to show: all, or announcements. The bell's panel and
	 * the Notifications page share the choice, and the browser remembers it.
	 * Someone signed out has only announcements, so it is not offered to them.
	 */
	const CHOICES: { id: Filter; name: string; title: string }[] = [
		{ id: 'all', name: 'All', title: 'Everything' },
		{
			id: 'announcements',
			name: 'Announcements',
			title: 'Only announcements, and those you dismissed'
		}
	];
</script>

{#if account.status === 'in'}
	<div class="filter switch" role="group" aria-label="Which notifications" {@attach thumb}>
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
</style>
