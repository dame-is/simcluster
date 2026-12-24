<!--
  The small drawings on the music board in the Create room: what a cap does (play,
  record, undo, the dice) and what a module is (a drum, keys, strings). Each
  is drawn in whatever colour the words beside it are.
-->
<script lang="ts" module>
	const PATHS = {
		play: 'M5 3.5v9l7.5-4.5z',
		stop: 'M4.5 4.5h7v7h-7z',
		undo: 'M6 4 3 7l3 3M3.5 7H9a3.5 3.5 0 0 1 0 7H7',
		chevron: 'm6 4 4 4-4 4',
		plus: 'M8 3.5v9M3.5 8h9',
		x: 'm4 4 8 8m0-8-8 8',
		dice: 'M3.5 3.5h9v9h-9zM6 6h.01M10 6h.01M8 8h.01M6 10h.01M10 10h.01',
		clear: 'M3.5 12.5h9M5 10l5.5-5.5 2 2L7 12H5z',
		shelf: 'M3 3.5h3v9H3zM6.5 3.5h3v9h-3zM10.4 4.6l2.6-.7 2 8-2.6.7z',
		// A glass to look through, for finding a tape on the shelf.
		find: 'M7 11.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zM10.3 10.3l3.2 3.2',
		// A cassette: its two hubs, and the opening the tape shows through.
		tape: 'M2.5 4h11v8h-11zM5.8 7.5h.01M10.2 7.5h.01M5 12l1-2.2h4l1 2.2',
		// Out of a box and up, which is what sharing is drawn as on a phone.
		share: 'M8 9.5v-7M5.2 5.2 8 2.5l2.8 2.7M4 8v5h8V8',
		link: 'M6.9 9.1a2.4 2.4 0 0 0 3.4 0l2-2a2.4 2.4 0 0 0-3.4-3.4l-.7.7M9.1 6.9a2.4 2.4 0 0 0-3.4 0l-2 2a2.4 2.4 0 0 0 3.4 3.4l.7-.7',
		download: 'M8 2.5v7M5.2 6.8 8 9.5l2.8-2.7M3.5 12.5h9',
		click: 'M6 13.5h4L8.6 2.5H7.4zM8 9.5l3.5-5',
		copy: 'M5.5 5.5h7v7h-7zM3.5 10.5v-7h7',
		// A disk, which is what saving has been drawn as for longer than there have been tapes on a site.
		save: 'M3.5 3.5h7l2 2v7h-9zM6 3.5v3h3.5v-3M5.5 12.5v-3.5h5v3.5',
		check: 'm3.5 8.5 3 3 6-6.5',
		mic: 'M8 2.5a2 2 0 0 1 2 2v3a2 2 0 0 1-4 0v-3a2 2 0 0 1 2-2zM4.5 7.5a3.5 3.5 0 0 0 7 0M8 11v2.5',
		drums:
			'M3 6.5c0-1.4 2.2-2.5 5-2.5s5 1.1 5 2.5v4c0 1.4-2.2 2.5-5 2.5s-5-1.1-5-2.5zM3 6.5C3 7.9 5.2 9 8 9s5-1.1 5-2.5',
		synth: 'M2.5 4.5h11v7h-11zM5.5 4.5v4M8 4.5v4M10.5 4.5v4',
		bass: 'M3 12.5c3 0 4.5-2 4.5-4.5S6 4 4.5 4 3 5 3 6M11 5.5h.01M11 8.5h.01',
		strings: 'M4 2.5v11M8 2.5v11M12 2.5v11M2.5 6.5h11',
		theremin: 'M2.5 11c2-6 4-6 5.5-2.5s3 3.5 5.5-3',
		pads: 'M3 3h4v4H3zM9 3h4v4H9zM3 9h4v4H3zM9 9h4v4H9z',
		voice: 'M2.5 8h1.5M5.5 5.5v5M8 3.5v9M10.5 6v4M13 7.5v1',
		// Drawn as a disc, below.
		record: ''
	} as const;

	export type GlyphName = keyof typeof PATHS;
</script>

<script lang="ts">
	let { name, size = 16 }: { name: GlyphName; size?: number } = $props();
</script>

<svg viewBox="0 0 16 16" width={size} height={size} aria-hidden="true">
	{#if name === 'play' || name === 'stop'}
		<path d={PATHS[name]} fill="currentColor" />
	{:else if name === 'record'}
		<circle cx="8" cy="8" r="4.5" fill="currentColor" />
	{:else}
		<path
			d={PATHS[name]}
			fill="none"
			stroke="currentColor"
			stroke-width="1.5"
			stroke-linecap="round"
			stroke-linejoin="round"
		/>
	{/if}
</svg>

<style>
	svg {
		flex: none;
	}
</style>
