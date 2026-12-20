<script lang="ts">
	import { resolve } from '$app/paths';
	import { count } from '#lib/data/text.ts';
	import { communityColor, communityOn } from './load.ts';
	import type { Directory } from './members.ts';

	/**
	 * Where an account sits, as the map names it: its community and the finer
	 * ones found inside it, coarsest first, each with how many accounts it
	 * holds. All in the community's ink, a little stronger at each step,
	 * which is how the card's small map shades the same three, so this is
	 * that map's key. Each one opens the directory narrowed to it.
	 */
	let { directory, path }: { directory: Directory; path: readonly string[] } = $props();

	const sizeOf = (name: string) => directory.groups.get(name)?.size ?? 0;
</script>

<span
	class="path"
	style:--c={communityColor(directory, path[0] ?? '')}
	style:--on={communityOn(directory, path[0] ?? '')}
>
	{#each path as name, at (name)}
		{#if at}<span class="in" aria-hidden="true">›</span>{/if}
		<a
			class="step"
			href={resolve(`/directory?community=${encodeURIComponent(name)}`)}
			aria-label="Community {name}, {count(sizeOf(name), 'account')}: see them in the directory"
		>
			<span class="badge mono" data-depth={at}>{name}</span>
			<span class="n mono">{sizeOf(name)}</span>
		</a>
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

	.step:hover .n {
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
