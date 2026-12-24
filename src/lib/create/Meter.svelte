<!--
  A level meter on the music board in the Create room: a short ladder of lights
  that fill as a module sounds, or the whole board with no `id`. It is told
  how loud things are on every frame (studio.watch) and writes that straight
  onto itself, so nothing else is drawn again for it.

  For someone who asks for less motion it stays as it is, unlit: the lights
  say nothing that the sound does not.
-->
<script lang="ts">
	import { prefersReducedMotion } from 'svelte/motion';
	import { studio } from './studio.svelte.ts';

	let { id, steps = 6 }: { id?: string; steps?: number } = $props();

	let ladder = $state<HTMLElement>();

	$effect(() => {
		const node = ladder;
		if (!node || prefersReducedMotion.current) return;
		let shown = 0;
		const stop = studio.watch((frame) => {
			// Up at once and down slowly, as a meter's needle falls. The root makes quiet things show.
			shown = Math.max(Math.sqrt(frame.peak(id)), shown * 0.88);
			node.style.setProperty('--level', shown < 0.01 ? '0' : shown.toFixed(3));
		});
		return () => {
			stop();
			node.style.removeProperty('--level');
		};
	});
</script>

<span class="meter" bind:this={ladder} aria-hidden="true">
	{#each { length: steps }, i (i)}
		<i style:--at={i / steps} data-top={i === steps - 1 || undefined}></i>
	{/each}
</span>

<style>
	.meter {
		--level: 0;

		display: inline-flex;
		flex: none;
		gap: 2px;
		align-items: center;
	}

	i {
		width: 5px;
		height: 14px;
		background: var(--ink);
		border-radius: 1px;
		/* Lit once the level is past this light's place on the ladder. */
		opacity: clamp(0.16, (var(--level) - var(--at)) * 24, 1);
	}

	i[data-top] {
		background: var(--text-primary);
	}
</style>
