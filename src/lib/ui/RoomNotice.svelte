<script lang="ts">
	import { store } from '#lib/data/store.svelte.ts';
	import { fold } from './motion.ts';
	import ReadOnly from './ReadOnly.svelte';

	/**
	 * A line under a room's name when the rooms could not be read, or a write
	 * did not save. It opens its own space and closes it again, so the room
	 * below it is moved down and back up, not jolted.
	 *
	 * For a member who can't write here at all, a quieter line says so before
	 * they try (./ReadOnly.svelte), and this one takes its place when they do.
	 */
	const failed = $derived(store.shared?.error ?? null);
</script>

{#if failed}
	<p class="notice" role="alert" in:fold out:fold>
		<span>{failed}</span>
		<button class="btn" data-size="small" data-kind="quiet" onclick={() => store.shared?.dismiss()}>
			OK
		</button>
	</p>
{:else}
	<ReadOnly />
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
