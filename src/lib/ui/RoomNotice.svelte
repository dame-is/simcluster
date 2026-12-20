<script lang="ts">
	import { resolve } from '$app/paths';
	import { roomsNote } from '#lib/atproto/standing.svelte.ts';
	import { store } from '#lib/data/store.svelte.ts';

	/**
	 * One line under a room's name saying whose rooms these are: practice
	 * (this browser only) or the group's, and what went wrong if a write did
	 * not save.
	 */
	const note = $derived(roomsNote());
	const failed = $derived(store.mode === 'shared' ? (store.shared?.error ?? null) : null);
</script>

{#if failed}
	<p class="notice" data-kind="error" role="alert">
		<span>{failed}</span>
		<button class="btn" data-size="small" data-kind="quiet" onclick={() => store.shared?.dismiss()}>
			OK
		</button>
	</p>
{:else if store.mode === 'practice'}
	<p class="notice">
		<span>
			<strong>Practice.</strong> What you write here stays in this browser.
			{#if note}{note.text}{/if}
		</span>
		{#if note?.signIn}
			<button class="btn" data-size="small" popovertarget="site-who">Sign in</button>
		{:else if note?.toGroup}
			<a class="btn" data-size="small" href={resolve('/group')}>The group</a>
		{/if}
	</p>
{:else if note}
	<p class="notice" aria-live="polite"><span>{note.text}</span></p>
{/if}

<style>
	.notice {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 8px 16px;
		margin-top: calc(var(--cell) / 2);
		padding: 8px 12px;
		font-size: 0.9rem;
		color: var(--text-secondary);
		background: var(--surface-subtle);
		border: 1px solid var(--border-subtle);
		border-radius: var(--radius-control);
	}

	.notice[data-kind='error'] {
		color: var(--text-primary);
		background: var(--danger-soft);
		border-color: var(--danger-border);
	}
</style>
