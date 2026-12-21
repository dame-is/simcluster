<script lang="ts" module>
	export { bones };
</script>

<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';

	/**
	 * The two lists the Directory keeps, at the head of each: everyone in it,
	 * and the servers they are on (/directory/hosts). Links, so each list has
	 * an address of its own; the one open is marked as the page you are on.
	 */
	let { accounts, hosts }: { accounts: number; hosts: number } = $props();

	const onHosts = $derived(page.url.pathname.replace(/\/+$/, '').endsWith('/directory/hosts'));
</script>

{#snippet bones()}
	<div class="tabs">
		<i class="bone" data-shape="block" style:--bone-w="8em" style:--bone-h="32px"></i>
		<i class="bone" data-shape="block" style:--bone-w="6.5em" style:--bone-h="32px"></i>
	</div>
{/snippet}

<nav class="tabs" aria-label="Directory">
	<a
		class="btn"
		data-size="small"
		href={resolve('/directory')}
		aria-current={onHosts ? undefined : 'page'}
	>
		Accounts <span class="n mono">{accounts}</span>
	</a>
	<a
		class="btn"
		data-size="small"
		href={resolve('/directory/hosts')}
		aria-current={onHosts ? 'page' : undefined}
		title="The servers they are on, and which take new accounts"
	>
		Hosts <span class="n mono">{hosts}</span>
	</a>
</nav>

<style>
	/* A cell high, so what comes under it starts on one of the paper's lines. */
	.tabs {
		display: flex;
		gap: 4px;
		align-items: center;
		min-height: var(--cell);
	}

	/* The list you are on, as a pressed button shows it. */
	.btn[aria-current='page'] {
		color: var(--accent-soft-fg);
		background: var(--accent-soft);
		border-color: var(--accent-soft-border);
	}

	.n {
		font-size: calc(0.8rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	.btn[aria-current='page'] .n {
		color: inherit;
	}

	/* The buttons fill the row on a phone, so a little room under them before the search. */
	@media (max-width: 760px) {
		.tabs {
			margin-bottom: var(--u);
		}

		.tabs .btn {
			flex: 1 1 0;
		}
	}
</style>
