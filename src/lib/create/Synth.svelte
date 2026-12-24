<!--
  The synth on the music board in the Create room: keys to play it with, a grid to
  place its notes on, and the knobs that shape its sound. A bass is the same
  module with its sound two octaves down.
-->
<script lang="ts">
	import Keys from './Keys.svelte';
	import Notes from './Notes.svelte';
	import Pager from './Pager.svelte';
	import { Pages } from './pager.svelte.ts';
	import Section from './Section.svelte';
	import Sound from './Sound.svelte';
	import { PATCH_IDS, type Track } from './tape.ts';

	let { track }: { track: Track } = $props();

	const pages = new Pages();
	/** The lowest key in view, which the grid of notes follows. */
	let low = $state(0);
	let placing = $state(false);

	// The strings have their own two sounds (./Strings.svelte).
	const starts = PATCH_IDS.filter((id) => id !== 'harp' && id !== 'zither');
</script>

<Section name="Keys">
	<Keys {track} bind:low />
</Section>

<Section name="Place notes" bind:open={placing}>
	{#snippet tools()}
		<Pager {pages} />
	{/snippet}
	<Notes {track} {pages} {low} />
</Section>

<Section name="Sound">
	<Sound {track} {starts} />
</Section>
