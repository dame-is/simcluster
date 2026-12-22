<script lang="ts">
	import type { Ground } from '#lib/directory/ground.ts';
	import { communityColor, communityOn } from '#lib/directory/load.ts';
	import type { Directory } from '#lib/directory/members.ts';
	import { fmt } from '#lib/map/format.ts';
	import { BORDERS, sidesOf, TEAMS, type Bridge, type Team } from './board.ts';
	import { built, centres, middle, span, type Point, type Segment } from './geometry.ts';

	/**
	 * The three bridges, drawn on the Map's own ground (src/lib/directory/
	 * ground.ts): each community's territory in its colour, a disc with its
	 * letter at the middle of its accounts, and a bridge across each border.
	 * Planks already laid are dark, from both banks toward the middle; the
	 * rest of the bridge is faint. A bridge with no target yet is drawn faint
	 * all the way, with its count beside it. The list under it on the page
	 * says the same in words.
	 */
	let {
		ground,
		directory,
		bridges,
		mine = null
	}: {
		ground: Ground;
		directory: Directory;
		/** What has been built, or null with no season to show. */
		bridges: Bridge[] | null;
		/** The viewer's own team, drawn a little stronger. */
		mine?: Team | null;
	} = $props();

	/** Clear space round the ground, in the map's own units. */
	const EDGE = 24;

	const isTeam = (c: string | undefined): c is Team =>
		(TEAMS as readonly string[]).includes(c ?? '');
	const centre = $derived(
		centres(ground.x, ground.y, (i) => {
			const c = directory.members[i]?.community;
			return isTeam(c) ? c : null;
		})
	);

	const lines = $derived(
		BORDERS.flatMap((border) => {
			const [a, b] = sidesOf(border);
			const from = centre[a];
			const to = centre[b];
			if (!from || !to) return [];
			const s = span(from, to);
			const bridge = bridges?.find((x) => x.border === border) ?? null;
			const done = bridge?.target ? bridge.planks / bridge.target : 0;
			return [{ border, a, b, s, bridge, parts: built(s, done), label: labelAt(s) }];
		})
	);

	/** The middle of the three banks, which every bridge's label is pushed away from. */
	const hub = $derived.by(() => {
		const all = TEAMS.flatMap((t) => (centre[t] ? [centre[t]] : []));
		return all.length
			? {
					x: all.reduce((n, p) => n + p.x, 0) / all.length,
					y: all.reduce((n, p) => n + p.y, 0) / all.length
				}
			: { x: ground.width / 2, y: ground.height / 2 };
	});

	/** Where a bridge's count goes: off its middle, on the side away from the hub, clear of the deck. */
	function labelAt(s: Segment): Point {
		const mid = middle(s);
		// The bridge's normal, turned to face away from the hub.
		let nx = -(s.y2 - s.y1);
		let ny = s.x2 - s.x1;
		const len = Math.hypot(nx, ny) || 1;
		nx /= len;
		ny /= len;
		if (nx * (mid.x - hub.x) + ny * (mid.y - hub.y) < 0) {
			nx = -nx;
			ny = -ny;
		}
		// A label is wide and short, so it goes further out from a bridge that slants.
		const out = 34 + Math.abs(nx) * 84;
		return { x: mid.x + nx * out, y: mid.y + ny * out };
	}

	function summary(): string {
		if (!bridges) return 'The three communities on the map, with a bridge across each border.';
		return lines
			.map(({ a, b, bridge }) =>
				bridge
					? `${a} to ${b}: ${fmt(bridge.planks)} planks${bridge.target ? ` of ${fmt(bridge.target)}` : ''}`
					: `${a} to ${b}`
			)
			.join('. ');
	}
</script>

<svg
	class="bridges"
	viewBox="{-EDGE} {-EDGE} {ground.width + 2 * EDGE} {ground.height + 2 * EDGE}"
	role="img"
	aria-label={summary()}
>
	{#each ground.broad as d, c (c)}
		{const letter = $derived(directory.communities[c])}
		<path
			class={['land', letter === mine && 'mine']}
			{d}
			style:--c={communityColor(directory, letter)}
		/>
	{/each}
	<g class="dots">
		{#each ground.x as x, i (i)}
			<circle cx={x} cy={ground.y[i]} r="3.5" />
		{/each}
	</g>
	{#each lines as line (line.border)}
		<g class="bridge">
			<title>{line.a} and {line.b}</title>
			<line class="deck" x1={line.s.x1} y1={line.s.y1} x2={line.s.x2} y2={line.s.y2} />
			{#each line.parts as part, k (k)}
				<line class="laid" x1={part.x1} y1={part.y1} x2={part.x2} y2={part.y2} />
			{/each}
			{#if line.bridge}
				<text
					class="count"
					x={line.label.x}
					y={line.label.y}
					text-anchor="middle"
					dominant-baseline="central"
				>
					{fmt(line.bridge.planks)}{line.bridge.target ? ` / ${fmt(line.bridge.target)}` : ''}
				</text>
			{/if}
		</g>
	{/each}
	{#each TEAMS as team (team)}
		{const at = $derived(centre[team])}
		{#if at}
			<g
				class="bank"
				style:--c={communityColor(directory, team)}
				style:--on={communityOn(directory, team)}
			>
				<circle cx={at.x} cy={at.y} r="30" />
				<text x={at.x} y={at.y} text-anchor="middle" dominant-baseline="central">{team}</text>
			</g>
		{/if}
	{/each}
</svg>

<style>
	.bridges {
		display: block;
		width: 100%;
		height: auto;
		overflow: visible;
	}

	.land {
		fill: color-mix(in srgb, var(--c) 9%, transparent);
		stroke: color-mix(in srgb, var(--c) 45%, transparent);
		stroke-width: 1;
		vector-effect: non-scaling-stroke;
	}

	.land.mine {
		fill: color-mix(in srgb, var(--c) 18%, var(--bg-elevated));
		stroke: var(--c);
		stroke-width: 1.5;
	}

	.dots circle {
		fill: var(--text-primary);
		opacity: 0.18;
	}

	/* Planks across the bridge: short dashes on a wide line. */
	.deck,
	.laid {
		stroke-width: 22;
		stroke-dasharray: 6 4;
		stroke-linecap: butt;
	}

	.deck {
		stroke: var(--text-tertiary);
		opacity: 0.35;
	}

	.laid {
		stroke: var(--text-primary);
	}

	.count {
		font-family: var(--font-mono);
		letter-spacing: var(--mono-tracking);
		word-spacing: var(--mono-word);
		font-size: 30px;
		font-weight: 600;
		fill: var(--text-primary);
		paint-order: stroke;
		stroke: var(--bg-elevated);
		stroke-width: 8px;
		stroke-linejoin: round;
	}

	.bank circle {
		fill: var(--c);
		stroke: var(--bg-elevated);
		stroke-width: 4;
	}

	.bank text {
		font-size: 30px;
		font-weight: 700;
		fill: var(--on);
	}
</style>
