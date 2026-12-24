<!--
  The drum machine on the music board in the Create room: six sounds down and the
  steps of the tape across, in one of four kits. A sound's name is a cap
  that plays it, and what is played that way while the tape records is
  written where it fell.
-->
<script lang="ts">
	import Switch from '#lib/ui/Switch.svelte';
	import Grid from './Grid.svelte';
	import Pager from './Pager.svelte';
	import { Pages } from './pager.svelte.ts';
	import Section from './Section.svelte';
	import { studio } from './studio.svelte.ts';
	import { KIT_IDS, KITS, PIECES, type KitId, type Track } from './tape.ts';

	let { track }: { track: Track } = $props();

	const pages = new Pages();
	const rows = PIECES.map((piece, pitch) => ({ pitch, name: piece.name }));
	const kits = KIT_IDS.map((id) => ({ id, name: KITS[id] }));

	// The figures 1 to 6 on the computer's keyboard play the six sounds.
	$effect(() =>
		studio.plays(track.id, (figure) => {
			if (figure < PIECES.length) studio.hit(track.id, figure);
		})
	);
</script>

<Section name="Steps">
	{#snippet tools()}
		<Pager {pages} />
	{/snippet}
	<Grid
		{track}
		{rows}
		{pages}
		label="{track.name}: steps"
		tap={(pitch) => studio.hit(track.id, pitch)}
	/>
</Section>

<Section name="Kit">
	<Switch
		options={kits}
		value={track.kit ?? 'paper'}
		pick={(kit: KitId) => studio.tune(track.id, { kit })}
		label="Kit"
	/>
</Section>
