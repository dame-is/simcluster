<script lang="ts">
	import { count } from '#lib/data/text.ts';
	import Frame from './Frame.svelte';
	import { type Hung, type MuseumFile, shownUri } from './museum.ts';
	import { wantPosts } from './posts.svelte.ts';

	/** A wall of pieces, hung a few dozen at a time so a big gallery reads only what is looked at. */
	let {
		file,
		pieces,
		label
	}: { file: MuseumFile; pieces: readonly Hung[]; label?: (piece: Hung) => string } = $props();

	const STEP = 48;
	let shown = $state(STEP);
	const hung = $derived(pieces.slice(0, shown));

	$effect(() => {
		wantPosts(
			hung
				.filter((p) => !(p.a !== undefined && file.artists[p.a][1] === null))
				.map((p) => shownUri(file, p))
		);
	});
</script>

<ul class="wall">
	{#each hung as piece (piece.r)}
		<li><Frame {file} {piece} label={label?.(piece)} /></li>
	{/each}
</ul>
{#if pieces.length > shown}
	<button class="btn more" type="button" onclick={() => (shown += STEP)}>
		Hang {Math.min(STEP, pieces.length - shown)} more ({count(pieces.length - shown, 'piece')} not yet
		on the wall)
	</button>
{/if}

<style>
	.wall {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
		gap: 20px 16px;
	}

	.more {
		justify-self: start;
		margin-top: 20px;
	}

	@media (max-width: 520px) {
		.wall {
			grid-template-columns: repeat(2, minmax(0, 1fr));
			gap: 16px 10px;
		}
	}
</style>
