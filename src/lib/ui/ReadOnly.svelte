<script lang="ts">
	import { account } from '#lib/atproto/account.svelte.ts';
	import { spaceless } from '#lib/atproto/spaceless.svelte.ts';
	import { SPACELESS_URL } from '#lib/site.ts';
	import { fold } from './motion.ts';

	/**
	 * A line under a room's name for a member whose own server keeps no
	 * spaces (src/lib/atproto/spaceless.svelte.ts): they can read the room and
	 * not write in it, and it is better said before they try. It stands for as
	 * long as that is so. Nothing at all for anyone else.
	 */
</script>

{#if spaceless.has(account.did)}
	<p class="read-only small" role="status" in:fold>
		Your server{#if account.server}, <strong>{account.server}</strong>,{/if} doesn’t keep spaces yet,
		and that is where what you write here would go. You can read everything, but not write.
		<a href={SPACELESS_URL}>What works and what doesn’t</a>.
	</p>
{/if}

<style>
	.read-only {
		margin-top: calc(var(--cell) / 2);
		padding: 8px 12px;
		color: var(--text-secondary);
		background: var(--bg-elevated);
		border: 1px solid var(--border-medium);
		border-radius: var(--radius-control);
		overflow-wrap: anywhere;
	}
</style>
