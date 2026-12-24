<!--
  A synth's or the strings' notes on the music board in the Create room, as a grid
  to place them on: a row a note of the scale, the highest at the top, and a
  square a step. It is the other way to write a part, beside playing it: a
  note is put exactly where it is wanted, at the length chosen here.
-->
<script lang="ts">
	import Switch from '#lib/ui/Switch.svelte';
	import Grid from './Grid.svelte';
	import type { Pages } from './pager.svelte.ts';
	import { studio } from './studio.svelte.ts';
	import { baseOf, isRoot, nameOf, type Track } from './tape.ts';

	let {
		track,
		pages,
		low = 0,
		rows: count = 10
	}: {
		track: Track;
		pages: Pages;
		/** The lowest note shown, as a step of the scale. */
		low?: number;
		rows?: number;
	} = $props();

	const tape = $derived(studio.tape);

	const rows = $derived(
		Array.from({ length: count }, (_, i) => {
			const pitch = low + count - 1 - i;
			return { pitch, name: nameOf(tape, pitch, baseOf(track)), root: isRoot(tape, pitch) };
		})
	);

	const LENGTHS = [
		{ id: '1', name: 'Short' },
		{ id: '2', name: 'Medium' },
		{ id: '4', name: 'Long' },
		{ id: '8', name: 'Held' }
	] as const;
	let length = $state<(typeof LENGTHS)[number]['id']>('2');
</script>

<div class="notes">
	<div class="cr-row">
		<span class="cr-name mono" id="{track.id}-length">A note lasts</span>
		<Switch
			options={LENGTHS}
			value={length}
			pick={(id) => (length = id)}
			labelledby="{track.id}-length"
		/>
	</div>
	<Grid {track} {rows} {pages} length={Number(length)} label="{track.name}: notes" />
</div>

<style>
	.notes {
		display: grid;
		gap: 10px;
		min-width: 0;
	}
</style>
