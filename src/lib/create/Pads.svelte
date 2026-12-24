<!--
  The pads on the music board in the Create room: twelve to play by hand. Six are
  the site's own noises (a knock, a cluck, a pop), tuned to the tape so they
  sit in whatever is playing, and six are a drum kit. What is played while
  the tape records is written where it fell.
-->
<script lang="ts">
	import Switch from '#lib/ui/Switch.svelte';
	import Grid from './Grid.svelte';
	import Pager from './Pager.svelte';
	import { Pages } from './pager.svelte.ts';
	import Section from './Section.svelte';
	import { studio } from './studio.svelte.ts';
	import { KIT_IDS, KITS, PADS, type KitId, type Track } from './tape.ts';

	let { track }: { track: Track } = $props();

	const pages = new Pages();
	let placing = $state(false);
	const rows = PADS.map((pad, pitch) => ({ pitch, name: pad.name }));
	const kits = KIT_IDS.map((id) => ({ id, name: KITS[id] }));

	/** The pads held down from the computer's keyboard, which go down as if pressed. */
	let down = $state<number[]>([]);

	$effect(() =>
		studio.plays(track.id, (figure) => {
			studio.hit(track.id, figure);
			down = [...down, figure];
			return () => (down = down.filter((pad) => pad !== figure));
		})
	);
</script>

<Section name="Pads">
	{#snippet tools()}
		<Switch
			options={kits}
			value={track.kit ?? 'paper'}
			pick={(kit: KitId) => studio.tune(track.id, { kit })}
			label="Kit"
		/>
	{/snippet}
	<div class="pads">
		{#each PADS as pad, i (pad.id)}
			<button
				class="cr-cap pad"
				type="button"
				data-site={i < 6 || undefined}
				data-down={down.includes(i) || undefined}
				onpointerdown={(event) => {
					// On the way down, as a drum is: a pad that waits for the finger to lift is late.
					if (event.button !== 0) return;
					event.preventDefault();
					studio.hit(track.id, i);
				}}
				onclick={(event) => event.detail === 0 && studio.hit(track.id, i)}
			>
				{#if i < 10}<kbd class="mono figure">{(i + 1) % 10}</kbd>{/if}
				<span>{pad.name}</span>
			</button>
		{/each}
	</div>
</Section>

<Section name="Place hits" bind:open={placing}>
	{#snippet tools()}
		<Pager {pages} />
	{/snippet}
	<Grid
		{track}
		{rows}
		{pages}
		label="{track.name}: hits"
		tap={(pitch) => studio.hit(track.id, pitch)}
	/>
</Section>

<style>
	.pads {
		display: grid;
		grid-template-columns: repeat(6, minmax(0, 1fr));
		gap: 10px;
		padding: 10px 10px 6px;
		background: var(--well);
		border: var(--edge) solid var(--well-edge);
		border-radius: var(--radius-control);
	}

	.pad {
		--lift: 5px;

		display: grid;
		align-content: space-between;
		justify-items: start;
		min-width: 0;
		height: 72px;
		padding: 8px;
		overflow: hidden;
		font-size: 0.82rem;
		text-align: left;
		touch-action: manipulation;
	}

	.pad > span {
		grid-row: 2;
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	/* The site's own noises wear a tint, to tell them from the kit. */
	.pad[data-site] {
		background: color-mix(in srgb, var(--ink) 16%, var(--cap));
	}

	.figure {
		display: none;
		font-size: calc(0.68rem * var(--mono-scale));
		color: var(--text-faint);
	}

	@media (hover: hover) and (pointer: fine) {
		.figure {
			display: block;
		}
	}

	@container (max-width: 640px) {
		.pads {
			grid-template-columns: repeat(4, minmax(0, 1fr));
		}
	}

	@container (max-width: 380px) {
		.pads {
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}
	}
</style>
