<!--
  A module's place in the mix, on the music board in the Create room: how loud it
  is, where it sits between the left ear and the right, and how much of it
  goes to the room's echo and to the reverb.
-->
<script lang="ts">
	import Knob from './Knob.svelte';
	import { studio } from './studio.svelte.ts';
	import type { Track } from './tape.ts';

	let { track }: { track: Track } = $props();

	const side = (pan: number) =>
		pan === 0 ? 'In the middle' : `${Math.abs(pan)} to the ${pan < 0 ? 'left' : 'right'}`;
	const share = (value: number) => `${value} in 100`;

	const SENDS = [
		{ id: 'level', name: 'Level', rest: 80 },
		{ id: 'verb', name: 'Reverb', rest: 20 },
		{ id: 'echo', name: 'Echo', rest: 0 }
	] as const;
</script>

<div class="channel">
	{#each SENDS as send (send.id)}
		<Knob
			label={send.name}
			value={track[send.id]}
			text={share}
			rest={send.rest}
			onstart={() => studio.mark()}
			oninput={(value) => studio.tune(track.id, { [send.id]: value }, false)}
		/>
	{/each}
	<Knob
		label="Pan"
		value={track.pan}
		min={-100}
		max={100}
		step={5}
		bipolar
		text={side}
		rest={0}
		onstart={() => studio.mark()}
		oninput={(pan) => studio.tune(track.id, { pan }, false)}
	/>
</div>

<style>
	.channel {
		display: flex;
		flex-wrap: wrap;
		gap: 14px 10px;
		padding: 12px 10px;
		background: var(--well);
		border: var(--edge) solid var(--well-edge);
		border-radius: var(--radius-control);
	}
</style>
