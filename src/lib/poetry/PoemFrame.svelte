<script lang="ts">
	import type { PoemBoard, PoemTile } from '#lib/data/types.ts';
	import { layOut } from './layout.ts';
	import './tiles.css';

	/**
	 * A poem hung on the wall, drawn at whatever width it is given: its tiles
	 * on their paper with the gaps the poet left, their type sized to the
	 * frame (./layout.ts). It is one picture to a screen reader, named by the
	 * poem's words, since the words are read in order there and not where
	 * they happen to sit.
	 */
	let {
		tiles,
		board,
		label,
		frame = $bindable()
	}: {
		tiles: readonly PoemTile[];
		board: PoemBoard | null;
		/** The poem's words, a line to a row. */
		label: string;
		/** The paper, for drawing the poem as a picture in the same look (./picture.ts). */
		frame?: HTMLElement;
	} = $props();

	const laid = $derived(layOut(tiles, board));
</script>

{#if laid}
	<div
		class="frame poem-paper"
		role="img"
		aria-label={label}
		style:aspect-ratio={laid.aspect}
		bind:this={frame}
	>
		{#each laid.tiles as tile, i (i)}
			<span
				class="poem-tile"
				data-fragment={tile.fragment || undefined}
				style:left="{tile.left}%"
				style:top="{tile.top}%"
				style:font-size="{laid.font}cqw"
				style:--tilt="{tile.rot}deg"
			>
				{tile.word}
			</span>
		{/each}
	</div>
{/if}

<style>
	.frame {
		position: relative;
		width: 100%;
		overflow: hidden;
		container-type: inline-size;
	}

	.poem-tile {
		position: absolute;
		transform: translate(-50%, -50%) rotate(var(--tilt));
	}
</style>
