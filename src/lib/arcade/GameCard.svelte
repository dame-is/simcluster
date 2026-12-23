<script lang="ts" module>
	export { bones };
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { Art } from './board.ts';
	import GameArt from './GameArt.svelte';
	import { bones as boardBones } from './Scoreboard.svelte';

	/**
	 * A game's card on the Arcade's front page: its picture, what it is, your
	 * best at it, the way to play it (`play`) and its scoreboard, which the
	 * page or ElsewhereCard.svelte puts in.
	 */
	let {
		name,
		about,
		art,
		best,
		play,
		children
	}: {
		name: string;
		about: string;
		art: Art;
		/** Your best, in a sentence. */
		best: string;
		play: Snippet;
		children: Snippet;
	} = $props();
</script>

<!-- A card until the scores have been read. -->
{#snippet bones()}
	<li class="card">
		<i class="bone art" data-shape="block"></i>
		<div class="about">
			<!-- svelte-ignore a11y_missing_content (a stand-in for a heading) -->
			<h2><i class="bone" style:--bone-w="62%"></i></h2>
			<div class="lines">
				<i class="bone"></i>
				<i class="bone" style:--bone-w="72%"></i>
			</div>
			<p class="small"><i class="bone" style:--bone-w="11em"></i></p>
			<i class="bone" data-shape="block" style:--bone-w="4.6em"></i>
		</div>
		<div class="scores">{@render boardBones(3)}</div>
	</li>
{/snippet}

<li class="card">
	<div class="art">
		<GameArt {art} />
	</div>
	<div class="about">
		<h2 class="display">{name}</h2>
		<p>{about}</p>
		<p class="small muted">{best}</p>
		{@render play()}
	</div>
	<div class="scores">{@render children()}</div>
</li>

<style>
	.card {
		display: grid;
		grid-template-columns: calc(var(--cell) * 3) minmax(0, 1fr);
		gap: 20px;
		padding: 20px;
	}

	.art {
		display: grid;
		place-items: center;
		aspect-ratio: 1;
		color: color-mix(in srgb, var(--room) var(--name-mix), var(--text-primary));
		background: color-mix(in srgb, var(--room) var(--tile-mix), var(--bg-elevated));
		border: 1px solid color-mix(in srgb, var(--room) var(--tile-edge-mix), var(--tile-edge-base));
		border-radius: var(--radius-control);
	}

	.art :global(svg) {
		width: 70%;
	}

	/* The picture's place while there is no picture: the same square, with no ink of its own. */
	.bone.art {
		height: auto;
		border: 0;
	}

	.lines {
		display: grid;
		gap: 6px;
	}

	.lines,
	h2,
	.about .small {
		width: 100%;
	}

	.about {
		display: grid;
		gap: 8px;
		justify-items: start;
		align-content: start;
	}

	h2 {
		font-size: 1.5rem;
	}

	.scores {
		display: grid;
		gap: 8px;
		align-content: start;
		grid-column: 1 / -1;
		padding-top: 16px;
		border-top: 1px solid var(--border-subtle);
	}
</style>
