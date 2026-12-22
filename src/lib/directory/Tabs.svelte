<script lang="ts" module>
	export { bones };
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { group } from '#lib/atproto/group.svelte.ts';

	/**
	 * The lists the Directory keeps, at the head of each: everyone in it, and
	 * the servers they are on (/directory/hosts). A member has a third while
	 * the group has guests: who they are (/directory/guests), which nobody
	 * else can see. Links, so each list has
	 * an address of its own; the one open is marked as the page you are on,
	 * underlined in the room's colour. Text and not buttons, so they read as
	 * where you are and not as more tools. A list can put a link of its own
	 * at the far end of the row (`end`).
	 */
	let { accounts, hosts, end }: { accounts: number; hosts: number; end?: Snippet } = $props();

	const at = $derived(page.url.pathname.replace(/\/+$/, ''));
	const on = $derived(
		at.endsWith('/directory/hosts')
			? 'hosts'
			: at.endsWith('/directory/guests')
				? 'guests'
				: 'accounts'
	);
	/** How many guests the group has: none for anyone who can't read its member list. */
	const guests = $derived(group.guests?.size ?? 0);
</script>

{#snippet bones()}
	<div class="tabs">
		<i class="bone" style:--bone-w="7.5em"></i>
		<i class="bone" style:--bone-w="5.5em"></i>
	</div>
{/snippet}

<nav class="tabs" aria-label="Directory">
	<a href={resolve('/directory')} aria-current={on === 'accounts' ? 'page' : undefined}>
		Accounts <span class="n mono">{accounts}</span>
	</a>
	<a
		href={resolve('/directory/hosts')}
		aria-current={on === 'hosts' ? 'page' : undefined}
		title="The servers they are on, and which take new accounts"
	>
		Hosts <span class="n mono">{hosts}</span>
	</a>
	{#if guests || on === 'guests'}
		<a
			href={resolve('/directory/guests')}
			aria-current={on === 'guests' ? 'page' : undefined}
			title="The people the group has asked in by hand"
		>
			Guests {#if guests}<span class="n mono">{guests}</span>{/if}
		</a>
	{/if}
	{#if end}<span class="end">{@render end()}</span>{/if}
</nav>

<style>
	/* A cell high, so what comes under it starts on one of the paper's lines. */
	.tabs {
		display: flex;
		gap: calc(var(--u) * 3);
		align-items: stretch;
		height: var(--cell);
		margin-bottom: var(--u);
	}

	a {
		display: inline-flex;
		gap: 8px;
		align-items: center;
		font-weight: 600;
		color: var(--text-secondary);
		text-decoration: none;
		border-bottom: 3px solid transparent;
		transition:
			color var(--motion-quick) var(--ease-soft),
			border-color var(--motion-quick) var(--ease-soft);
	}

	@media (hover: hover) {
		a:hover {
			color: var(--text-primary);
			border-bottom-color: var(--border-strong);
		}
	}

	a[aria-current='page'] {
		color: var(--text-primary);
		border-bottom-color: var(--room);
	}

	a:focus-visible {
		outline: 2px solid var(--text-accent);
		outline-offset: 2px;
	}

	.n {
		font-size: calc(0.8rem * var(--mono-scale));
		font-weight: 400;
		color: var(--text-tertiary);
	}

	.bone {
		align-self: center;
	}

	.end {
		display: inline-flex;
		align-items: center;
		margin-left: auto;
		font-size: 0.9rem;
	}
</style>
