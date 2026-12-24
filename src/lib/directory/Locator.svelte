<script lang="ts">
	import { outlinesIn } from './ground.ts';
	import { communityColor, loadGround } from './load.ts';
	import type { Directory, Member } from './members.ts';

	/**
	 * Where one account sits on the map, in small: the three communities'
	 * ground, its own a little stronger, the finer community it is in
	 * stronger again, the finest one solid, and a ring round its own dot. The
	 * outlines and places are the Map room's (ground.ts), so this is that map
	 * and not a sketch of it. GroupPath names the same three in the same
	 * shades.
	 */
	let { directory, member }: { directory: Directory; member: Member } = $props();

	const ground = loadGround();
	// The finer communities that hold the account, the finest last.
	const finer = $derived(member.path.slice(1));
	// Which accounts share the finest community with it.
	const finest = $derived(directory.levels.at(-1)?.cluster ?? []);
	const near = (i: number) => finer.length > 0 && finest[i] === finest[member.index];
	/** Clear space round the ground, in the map's own units. */
	const EDGE = 12;
</script>

<div class="locator" style:--c={communityColor(directory, member.community)}>
	{#await ground then g}
		{#if g}
			<svg
				viewBox="{-EDGE} {-EDGE} {g.width + 2 * EDGE} {g.height + 2 * EDGE}"
				role="img"
				aria-label="Where this account sits on the map: in {member.path.join(', in ')}"
			>
				{#each g.broad as d, c (c)}
					{const letter = $derived(directory.communities[c])}
					{#if letter === member.community}
						<path class="broad mine" {d} />
					{:else}
						<path class="broad" {d} style:--c={communityColor(directory, letter)} />
					{/if}
				{/each}
				{#each finer as name, at (name)}
					<g class="part" data-depth={at + 1}>
						{#each outlinesIn(g, name) as d (d)}
							<path {d} />
						{/each}
					</g>
				{/each}
				<g class="dots">
					{#each g.x as x, i (i)}
						{#if i !== member.index}
							<circle class={{ near: near(i) }} cx={x} cy={g.y[i]} r={near(i) ? 6.5 : 4.5} />
						{/if}
					{/each}
				</g>
				<circle class="ring" cx={g.x[member.index]} cy={g.y[member.index]} r="30" />
				<circle class="me" cx={g.x[member.index]} cy={g.y[member.index]} r="10" />
			</svg>
		{/if}
	{/await}
</div>

<style>
	/* The map's own shape, kept while the ground is worked out so nothing jumps. */
	.locator {
		aspect-ratio: 1000 / 623;
		width: 100%;
	}

	svg {
		display: block;
		width: 100%;
		height: 100%;
		overflow: visible;
	}

	.broad {
		fill: color-mix(in srgb, var(--c) 8%, transparent);
		stroke: color-mix(in srgb, var(--c) 40%, transparent);
		stroke-width: 1;
		vector-effect: non-scaling-stroke;
	}

	.broad.mine {
		fill: color-mix(in srgb, var(--c) 16%, var(--bg-elevated));
		stroke: var(--c);
		stroke-width: 1.5;
	}

	/* A finer community is its finest parts side by side: one fill, and an edge of it to close the seams. */
	.part path {
		fill: color-mix(in srgb, var(--c) 42%, var(--bg-elevated));
		stroke: color-mix(in srgb, var(--c) 42%, var(--bg-elevated));
		stroke-width: 1;
		vector-effect: non-scaling-stroke;
	}

	.part[data-depth='2'] path {
		fill: var(--c);
		stroke: var(--c);
	}

	.dots circle {
		fill: var(--text-primary);
		opacity: 0.26;
	}

	/*
	 * The accounts in the finest community with it, in its ink and edged in
	 * paper, so they show on its own ground and off it: an account can sit
	 * away from the ground its community holds.
	 */
	.dots .near {
		fill: var(--c);
		stroke: var(--bg-elevated);
		stroke-width: 1;
		vector-effect: non-scaling-stroke;
		opacity: 1;
	}

	.ring {
		fill: none;
		stroke: var(--text-primary);
		stroke-width: 1.5;
		vector-effect: non-scaling-stroke;
	}

	.me {
		fill: var(--bg-elevated);
		stroke: var(--text-primary);
		stroke-width: 1.5;
		vector-effect: non-scaling-stroke;
	}
</style>
