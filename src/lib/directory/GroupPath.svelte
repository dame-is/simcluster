<script lang="ts">
	import { resolve } from '$app/paths';
	import { count } from '#lib/data/text.ts';
	import { communityColor, communityOn } from './load.ts';
	import type { Directory } from './members.ts';

	/**
	 * Where an account sits, as the map names it: its community and the finer
	 * ones found inside it, coarsest first. All in the community's ink, a
	 * little stronger at each step, which is how the card's small map shades
	 * the same three, so this is that map's key. `sizes` adds how many
	 * accounts each one holds, and `links` makes each one open the directory
	 * narrowed to it.
	 */
	let {
		directory,
		path,
		sizes = false,
		links = false
	}: { directory: Directory; path: readonly string[]; sizes?: boolean; links?: boolean } = $props();

	const sizeOf = (name: string) => directory.groups.get(name)?.size ?? 0;
	const spoken = $derived(
		path
			.map((name, at) => {
				const size = sizes ? ` (${count(sizeOf(name), 'account')})` : '';
				return `${at ? 'then ' : 'community '}${name}${size}`;
			})
			.join(', ')
	);
</script>

<span
	class="path"
	style:--c={communityColor(directory, path[0] ?? '')}
	style:--on={communityOn(directory, path[0] ?? '')}
>
	{#if !links}<span class="sr-only">{spoken}</span>{/if}
	{#each path as name, at (name)}
		{#if at}<span class="in" aria-hidden="true">›</span>{/if}
		{#if links}
			<a
				class="step"
				href={resolve(`/directory?community=${encodeURIComponent(name)}`)}
				aria-label="Community {name}, {count(sizeOf(name), 'account')}: see them in the directory"
			>
				<span class="badge mono" data-depth={at}>{name}</span>
				{#if sizes}<span class="n mono">{sizeOf(name)}</span>{/if}
			</a>
		{:else}
			<span class="step" aria-hidden="true">
				<span class="badge mono" data-depth={at}>{name}</span>
				{#if sizes}<span class="n mono">{sizeOf(name)}</span>{/if}
			</span>
		{/if}
	{/each}
</span>

<style>
	.path {
		display: inline-flex;
		flex-wrap: wrap;
		gap: 4px 6px;
		align-items: center;
	}

	.step {
		display: inline-flex;
		gap: 5px;
		align-items: center;
		text-decoration: none;
		border-radius: 11px;
	}

	a.step:hover .n {
		color: var(--text-primary);
		text-decoration: underline;
		text-underline-offset: 2px;
	}

	/* The map's badge for a community: its name, ringed in its ink. */
	.badge {
		display: inline-grid;
		place-items: center;
		min-width: 24px;
		height: 22px;
		padding: 0 6px;
		font-size: 11px;
		font-weight: 700;
		line-height: 1;
		color: var(--text-primary);
		background: color-mix(in srgb, var(--c) 16%, var(--bg-elevated));
		border: 1.5px solid var(--c);
		border-radius: 11px;
	}

	.badge[data-depth='1'] {
		background: color-mix(in srgb, var(--c) 42%, var(--bg-elevated));
	}

	.badge[data-depth='2'] {
		color: var(--on);
		background: var(--c);
	}

	.n {
		font-size: calc(0.8rem * var(--mono-scale));
		color: var(--text-tertiary);
	}

	.in {
		color: var(--text-faint);
	}
</style>
