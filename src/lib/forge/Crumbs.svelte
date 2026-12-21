<script lang="ts">
	import { crumbs } from './code.ts';
	import { forgeHref } from './link.ts';
	import { REPO_NAME } from './forge.svelte.ts';

	/**
	 * Where a folder or file is in the repository: each folder on the way,
	 * from the top, as a link to it, and the last part as where you are.
	 */
	let { path }: { path: string } = $props();

	const parts = $derived(crumbs(path));
</script>

<nav class="crumbs mono" aria-label="Where this is in the code">
	<a href={forgeHref({ view: 'front' })}>{REPO_NAME ?? 'code'}</a>
	{#each parts as part, i (part.path)}
		<span class="sep" aria-hidden="true">/</span>
		{#if i === parts.length - 1}
			<span aria-current="page">{part.name}</span>
		{:else}
			<a href={forgeHref({ view: 'tree', path: part.path })}>{part.name}</a>
		{/if}
	{/each}
</nav>

<style>
	.crumbs {
		display: flex;
		flex-wrap: wrap;
		gap: 2px 6px;
		align-items: baseline;
		font-size: calc(0.98rem * var(--mono-scale));
		overflow-wrap: anywhere;
	}

	.sep {
		color: var(--text-faint);
	}

	[aria-current='page'] {
		font-weight: 700;
	}
</style>
