<script lang="ts">
	import { account } from '#lib/atproto/account.svelte.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { fold } from './motion.ts';

	/**
	 * A line under a room's name when the rooms could not be read, or a write
	 * did not save. It opens its own space and closes it again, so the room
	 * below it is moved down and back up, not jolted.
	 *
	 * Where the member's server refused a write because their sign-in does not
	 * allow it, which is what happens to a sign-in from before the site began
	 * keeping that kind of record, the line has the way to mend it: signing in
	 * again, which comes back to this page.
	 */
	const failed = $derived(store.shared?.error ?? null);
	const again = $derived(store.shared?.again ?? false);
</script>

{#if failed}
	<p class="notice" role="alert" in:fold out:fold>
		<span>{failed}</span>
		<span class="ways">
			{#if again}
				<button
					class="btn"
					data-size="small"
					type="button"
					disabled={account.busy}
					onclick={() => account.signInAgain()}
				>
					Sign in again
				</button>
			{/if}
			<button
				class="btn"
				data-size="small"
				data-kind="quiet"
				type="button"
				onclick={() => store.shared?.dismiss()}
			>
				OK
			</button>
		</span>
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

	.ways {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		align-items: center;
	}
</style>
