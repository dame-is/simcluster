<script lang="ts">
	import { store } from '#lib/data/store.svelte.ts';

	/** A line under a room's name when the rooms could not be read, or a write did not save. */
	const failed = $derived(store.shared?.error ?? null);
</script>

{#if failed}
	<p class="notice" role="alert">
		<span>{failed}</span>
		<button class="btn" data-size="small" data-kind="quiet" onclick={() => store.shared?.dismiss()}>
			OK
		</button>
	</p>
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
		color: var(--text-primary);
		background: var(--danger-soft);
		border: 1px solid var(--danger-border);
		border-radius: var(--radius-control);
	}
</style>
