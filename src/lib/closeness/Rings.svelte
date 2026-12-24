<script lang="ts">
	import { account } from '#lib/atproto/account.svelte.ts';
	import Disc from '#lib/ui/Disc.svelte';
	import Lock from '#lib/ui/Lock.svelte';
	import type { Picture } from './picture.svelte.ts';
	import { besideOf, LINES, nearTop, radiusOf, SIZE, type Band } from './rings.ts';

	/**
	 * How close the signed-in person is to the simcluster, as a picture: the
	 * accounts on the Map, folded round into two rings with a line round each
	 * label, and the person's own disc as far in as their scores put them. The
	 * simcluster accounts are the solid dots in the middle and the simfriends
	 * the hollow ones round them, as the Directory's swatches have them
	 * (Tier.svelte), each in the Map's colour for its community and on the
	 * side it has there.
	 *
	 * So the way in is the score, and the way round is where on the Map the
	 * people they are mutuals with are. For someone outside both lines there is
	 * a padlock on the outer one, since the members' rooms are for people
	 * inside it. No dot is named. The picture is for
	 * the eye only: what shows it says the same in words.
	 */
	let {
		distance,
		picture
	}: {
		/** How far from the middle they are (distanceOf in ./rings.ts), or null to leave them out. */
		distance: number | null;
		picture: Picture;
	} = $props();

	/** How big the disc is, in the picture's own units, and the room it keeps from a line. */
	const DISC = 28;
	const CLEAR = DISC / 2 + 4;
	const BANDS: readonly Band[] = [
		[0, LINES[0] - CLEAR],
		[LINES[0] + CLEAR, LINES[1] - CLEAR],
		[LINES[1] + CLEAR, SIZE / 2 - CLEAR]
	];
	/** The lower right, clear of the two names, for someone with no side of their own. */
	const ANYWHERE = Math.PI / 4;

	let width = $state(0);

	const angle = $derived(picture.side ?? ANYWHERE);
	const r = $derived(radiusOf(distance ?? 0, BANDS));
	/** Whether they are there to be seen. */
	const here = $derived(distance !== null && picture.arrived);
	/** Where the disc sets out from as it comes in: the edge of the picture. */
	const away = $derived(SIZE / 2 - r);
	/** The names stand at the top of the lines, or at the foot of them when the person is up there. */
	const names = $derived(here && nearTop(angle) ? 1 : -1);
	const lock = $derived(distance !== null && distance > 2 ? besideOf(angle) : null);
	/** How big the padlock's badge is, in the picture's own units. */
	const BADGE = 22;
	const percent = (units: number) => (units / SIZE) * 100;
</script>

<div class="rings" aria-hidden="true" bind:clientWidth={width}>
	<svg viewBox="{-SIZE / 2} {-SIZE / 2} {SIZE} {SIZE}">
		<circle class="line" r={LINES[1]} />
		<circle class="line inner" r={LINES[0]} />
		{#each picture.dots as dot, i (i)}
			<circle
				class={['dot', { solid: dot.solid }]}
				cx={dot.x}
				cy={dot.y}
				r={dot.solid ? 2.4 : 2}
				style:--c={dot.color}
			/>
		{/each}
		<text y={names * LINES[0]}>simcluster</text>
		<text y={names * LINES[1]}>simfriends</text>
	</svg>
	{#if here && width}
		{#if lock !== null}
			<span
				class="lock"
				style:left="{50 + percent(LINES[1] * Math.cos(lock))}%"
				style:top="{50 + percent(LINES[1] * Math.sin(lock))}%"
				style:width="{percent(BADGE)}%"
			>
				<Lock size={Math.round((BADGE * 0.62 * width) / SIZE)} />
			</span>
		{/if}
		<span
			class="you"
			style:left="{50 + percent(r * Math.cos(angle))}%"
			style:top="{50 + percent(r * Math.sin(angle))}%"
			style:--dx="{percent(away * Math.cos(angle))}cqw"
			style:--dy="{percent(away * Math.sin(angle))}cqw"
		>
			<Disc
				author={{ id: account.did ?? '', name: account.name }}
				size={Math.round((DISC * width) / SIZE)}
				badge={false}
			/>
			<span class="tag">You</span>
		</span>
	{/if}
</div>

<style>
	.rings {
		position: relative;
		width: 100%;
		max-width: 380px;
		margin: 0 auto;
		aspect-ratio: 1;
		container-type: inline-size;
	}

	svg {
		display: block;
		width: 100%;
		height: 100%;
		overflow: visible;
	}

	/* The deeper in, the darker the ground. */
	.line {
		fill: color-mix(in srgb, var(--text-primary) 4%, transparent);
		stroke: var(--text-tertiary);
		stroke-width: 1.5;
	}

	.line.inner {
		stroke: var(--text-primary);
	}

	.dot {
		fill: none;
		stroke: var(--c);
		stroke-width: 1.2;
	}

	.dot.solid {
		fill: var(--c);
		stroke: none;
	}

	/* Each name stands on its own line, as a height does on a contour of a map. */
	text {
		font-size: 13px;
		font-weight: 700;
		text-anchor: middle;
		dominant-baseline: central;
		fill: var(--text-primary);
		stroke: var(--bg-elevated);
		stroke-width: 6px;
		stroke-linejoin: round;
		paint-order: stroke;
	}

	/* On the line itself, in the line's own ink. */
	.lock {
		position: absolute;
		display: grid;
		place-items: center;
		aspect-ratio: 1;
		color: var(--text-primary);
		background: var(--bg-elevated);
		border: 1.5px solid var(--text-tertiary);
		border-radius: 50%;
		translate: -50% -50%;
	}

	.you {
		position: absolute;
		display: grid;
		border-radius: 50%;
		box-shadow:
			0 0 0 1.5px var(--bg-elevated),
			0 0 0 3px var(--text-primary);
		translate: -50% -50%;
		animation: come-in calc(var(--motion-travel) * 3) var(--ease-soft) both;
	}

	@keyframes come-in {
		from {
			opacity: 0;
			translate: calc(-50% + var(--dx)) calc(-50% + var(--dy));
		}
	}

	.tag {
		position: absolute;
		top: calc(100% + 1px);
		left: 50%;
		padding: 0 5px;
		font-size: 0.78rem;
		font-weight: 700;
		line-height: 1.3;
		background: var(--bg-elevated);
		border-radius: var(--radius-pill);
		translate: -50% 0;
	}
</style>
