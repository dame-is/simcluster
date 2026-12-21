<script lang="ts">
	import { resolve } from '$app/paths';
	import { loadGround, outlinesIn } from './ground.ts';
	import { communityColor } from './load.ts';
	import type { Directory, Member } from './members.ts';
	import { profiles, shown } from './profiles.svelte.ts';

	/**
	 * Everyone in the Directory on the map, in small: the three communities'
	 * ground and a dot for each account, in its community's colour. The
	 * outlines and places are the Map room's (ground.ts), as on an account's
	 * card (Locator.svelte), so this is the map and not a sketch of it.
	 *
	 * It follows the list under it. The accounts the search and the filters
	 * leave are drawn in colour and the rest faintly, and a community picked
	 * has its ground drawn stronger, with a finer one inside it stronger
	 * again. Under a pointer the nearest account is named, and pressing it
	 * opens its page. That is for a pointer only: the list is the way to
	 * the same accounts by keys or by a screen reader.
	 */
	let {
		directory,
		lit,
		community
	}: {
		directory: Directory;
		/** The accounts the list shows now, by index; null when it shows everyone. */
		lit: ReadonlySet<number> | null;
		/** The community picked, at any level, or ''. */
		community: string;
	} = $props();

	const ground = loadGround();
	/** Clear space round the ground, in the map's own units. */
	const EDGE = 12;
	/** How near the pointer an account has to be to be named, in the map's own units. */
	const REACH = 28;

	/** The file's community the one picked sits in: A for A4b. */
	const letter = $derived.by(() => {
		let at = directory.groups.get(community);
		while (at?.parent) at = directory.groups.get(at.parent);
		return at?.name ?? '';
	});
	const finer = $derived(community && community !== letter ? community : '');

	let svg = $state<SVGSVGElement>();
	/** The account under the pointer, by index, or -1. */
	let hot = $state(-1);
	const member = $derived<Member | undefined>(directory.members[hot]);

	function near(event: PointerEvent, x: number[], y: number[]) {
		const matrix = svg?.getScreenCTM()?.inverse();
		if (!matrix || event.pointerType === 'touch') return;
		const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix);
		let best = -1;
		let nearest = REACH * REACH;
		for (let i = 0; i < x.length; i++) {
			if (lit && !lit.has(i)) continue;
			const d = (x[i] - p.x) ** 2 + (y[i] - p.y) ** 2;
			if (d < nearest) {
				nearest = d;
				best = i;
			}
		}
		hot = best;
	}

	const nameOf = (m: Member) => shown(profiles.get(m.did))?.displayName || m.handle;
</script>

<div class="map">
	{#await ground then g}
		{#if g}
			{const w = $derived(g.width + 2 * EDGE)}
			{const h = $derived(g.height + 2 * EDGE)}
			<svg
				bind:this={svg}
				viewBox="{-EDGE} {-EDGE} {w} {h}"
				role="img"
				aria-label="The {directory.members.length} accounts on the map, in {directory.communities
					.length} communities{lit ? `, with the ${lit.size} the list shows in colour` : ''}."
				onpointermove={(event) => near(event, g.x, g.y)}
				onpointerleave={() => (hot = -1)}
			>
				{#each g.broad as d, c (c)}
					{const name = $derived(directory.communities[c])}
					<path
						class="broad"
						data-picked={name === letter ? '' : undefined}
						data-faded={letter && name !== letter ? '' : undefined}
						{d}
						style:--c={communityColor(directory, name)}
					/>
				{/each}
				{#if finer}
					<g class="part" style:--c={communityColor(directory, letter)}>
						{#each outlinesIn(g, finer) as d (d)}
							<path {d} />
						{/each}
					</g>
				{/if}
				<g class="dots">
					{#each directory.members as m (m.index)}
						<circle
							class={{ off: !!lit && !lit.has(m.index) }}
							cx={g.x[m.index]}
							cy={g.y[m.index]}
							r="5"
							style:--c={communityColor(directory, m.community)}
						/>
					{/each}
				</g>
				{#if member}
					<!-- The account under the pointer: a ring round it, and the whole of it a link to its page. -->
					<a
						href={resolve('/directory/[account]', { account: member.slug })}
						tabindex="-1"
						aria-hidden="true"
					>
						<circle class="hit" cx={g.x[hot]} cy={g.y[hot]} r={REACH} />
						<circle class="ring" cx={g.x[hot]} cy={g.y[hot]} r="11" />
					</a>
				{/if}
			</svg>
			{#if member}
				<p
					class="tip"
					aria-hidden="true"
					data-below={g.y[hot] < g.height * 0.25 ? '' : undefined}
					data-end={g.x[hot] > g.width * 0.7 ? '' : undefined}
					style:left="{((g.x[hot] + EDGE) / w) * 100}%"
					style:top="{((g.y[hot] + EDGE) / h) * 100}%"
				>
					<strong>{nameOf(member)}</strong>
					<span class="mono">@{member.handle}</span>
				</p>
			{/if}
		{/if}
	{/await}
</div>

<style>
	/* The map's own shape, kept while the ground is worked out so nothing jumps. */
	.map {
		position: relative;
		aspect-ratio: 1024 / 647;
		width: 100%;
	}

	svg {
		display: block;
		width: 100%;
		height: 100%;
		overflow: visible;
	}

	.broad {
		fill: color-mix(in srgb, var(--c) 10%, transparent);
		stroke: color-mix(in srgb, var(--c) 45%, transparent);
		stroke-width: 1;
		vector-effect: non-scaling-stroke;
		transition: fill var(--motion-quick) var(--ease-soft);
	}

	.broad[data-picked] {
		fill: color-mix(in srgb, var(--c) 20%, var(--bg-elevated));
		stroke: var(--c);
		stroke-width: 1.5;
	}

	.broad[data-faded] {
		fill: color-mix(in srgb, var(--c) 4%, transparent);
		stroke: color-mix(in srgb, var(--c) 22%, transparent);
	}

	/* A finer community is its finest parts side by side: one fill, and an edge of it to close the seams. */
	.part path {
		fill: color-mix(in srgb, var(--c) 36%, var(--bg-elevated));
		stroke: color-mix(in srgb, var(--c) 36%, var(--bg-elevated));
		stroke-width: 1;
		vector-effect: non-scaling-stroke;
	}

	/*
	 * Each dot in its community's ink, ringed in the card's colour so close
	 * ones stay apart. The ring is in the map's units, so it shrinks with the
	 * map and a small map isn't all rings.
	 */
	.dots circle {
		fill: var(--c);
		stroke: var(--bg-elevated);
		stroke-width: 1.5;
		transition: opacity var(--motion-quick) var(--ease-soft);
	}

	.dots .off {
		fill: var(--text-primary);
		stroke: none;
		opacity: 0.14;
	}

	.hit {
		fill: transparent;
		cursor: pointer;
	}

	.ring {
		fill: none;
		stroke: var(--text-primary);
		stroke-width: 2;
		vector-effect: non-scaling-stroke;
		pointer-events: none;
	}

	/* The name of the account under the pointer, above it, or under it near the top. */
	.tip {
		position: absolute;
		z-index: 1;
		display: grid;
		max-width: 16rem;
		margin: 0;
		padding: 6px 10px;
		font-size: 0.86rem;
		line-height: 1.3;
		white-space: nowrap;
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-strong);
		border-radius: var(--radius-control);
		box-shadow: var(--shadow-pop, 0 4px 14px rgb(0 0 0 / 0.12));
		transform: translate(-50%, calc(-100% - 14px));
		pointer-events: none;
	}

	.tip[data-below] {
		transform: translate(-50%, 14px);
	}

	.tip[data-end] {
		transform: translate(calc(-100% + 24px), calc(-100% - 14px));
	}

	.tip[data-end][data-below] {
		transform: translate(calc(-100% + 24px), 14px);
	}

	.tip strong,
	.tip span {
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.tip span {
		font-size: calc(0.8rem * var(--mono-scale));
		color: var(--text-secondary);
	}
</style>
