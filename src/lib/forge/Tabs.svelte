<script lang="ts">
	import { forgeHref } from './link.ts';
	import { tabOf, type Where } from './where.ts';

	/**
	 * The room's two tabs on a phone: the code, and every change to it. In a
	 * wide window the latest changes are beside the code, with a link to all
	 * of them (./Side.svelte). On a phone that panel comes after the whole
	 * page, so the way to the changes is here, at the head of the room.
	 *
	 * Links, as the Directory's two lists have (src/lib/directory/Tabs.svelte),
	 * so each has an address and going back works. The code's tab stays lit in
	 * a folder or a file, and pressing it there goes to the top folder. The
	 * issues and the form are under neither tab, and show none (`tabOf` in
	 * ./where.ts): the dock has buttons for those.
	 */
	let { where }: { where: Where } = $props();

	const tab = $derived(tabOf(where));
</script>

{#if tab}
	<nav class="tabs" aria-label="The code and its changes">
		<a
			href={forgeHref({ view: 'front' })}
			aria-current={where.view === 'front' ? 'page' : tab === 'code' ? 'true' : undefined}
		>
			Code
		</a>
		<a
			href={forgeHref({ view: 'commits' })}
			aria-current={where.view === 'commits' ? 'page' : undefined}
		>
			Changes
		</a>
	</nav>
{/if}

<style>
	/* Half the line each, so either is easy to press, on a rule that runs under both. */
	.tabs {
		display: grid;
		grid-template-columns: 1fr 1fr;
		height: var(--cell);
		margin-bottom: calc(var(--u) * 2);
		border-bottom: 1px solid var(--border-subtle);
	}

	a {
		display: grid;
		place-items: center;
		margin-bottom: -1px;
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

	a[aria-current] {
		color: var(--text-primary);
		border-bottom-color: var(--room);
	}

	a:focus-visible {
		outline: 2px solid var(--text-accent);
		outline-offset: -2px;
	}
</style>
