<!--
  A synth's sound on the music board in the Create room: a sound to start from,
  the shape of its wave, and nine knobs to turn. Each knob says in a word
  what it does to the sound (how open it is, how long it rings), since the
  board is for playing with and not for knowing the names.
-->
<script lang="ts">
	import Switch from '#lib/ui/Switch.svelte';
	import Knob from './Knob.svelte';
	import { studio } from './studio.svelte.ts';
	import {
		KNOBS,
		PATCH_IDS,
		PATCHES,
		WAVES,
		type Patch,
		type PatchId,
		type Track,
		type Wave
	} from './tape.ts';

	let {
		track,
		starts = PATCH_IDS
	}: {
		track: Track;
		/** The sounds offered to start from. */
		starts?: readonly PatchId[];
	} = $props();

	const patch = $derived(track.patch ?? PATCHES.pluck.patch);

	/** The sound it started from, if no knob has been turned since. */
	const start = $derived(
		starts.find((id) => {
			const from: Patch = PATCHES[id].patch;
			return (Object.keys(from) as (keyof Patch)[]).every((key) => from[key] === patch[key]);
		}) ?? ''
	);

	/** The sound it last matched, which a knob pressed twice goes back to. */
	let base = $state<PatchId | null>(null);
	$effect(() => {
		if (start) base = start;
	});

	const percent = (value: number) => `${Math.round(value * 100)} in 100`;
	const octaves = (value: number) =>
		value === 0 ? 'As written' : `${Math.abs(value)} ${value > 0 ? 'up' : 'down'}`;
</script>

<div class="sound">
	<div class="cr-row">
		<label class="cr-set">
			<span class="cr-name mono">Start from</span>
			<select
				class="field"
				value={start}
				onchange={(event) => {
					const id = event.currentTarget.value as PatchId;
					if (id in PATCHES) studio.shape(track.id, { ...PATCHES[id].patch });
				}}
			>
				{#if !start}<option value="">Your own</option>{/if}
				{#each starts as id (id)}
					<option value={id}>{PATCHES[id].name}</option>
				{/each}
			</select>
		</label>
		<div class="cr-set">
			<span class="cr-name mono" id="{track.id}-wave">Wave</span>
			<Switch
				options={WAVES}
				value={patch.wave}
				pick={(wave: Wave) => studio.shape(track.id, { wave })}
				labelledby="{track.id}-wave"
			/>
		</div>
	</div>
	<div class="knobs">
		{#each KNOBS as knob (knob.id)}
			<Knob
				label={knob.name}
				value={patch[knob.id]}
				min={0}
				max={1}
				step={0.01}
				text={percent}
				rest={base ? PATCHES[base].patch[knob.id] : undefined}
				onstart={() => studio.mark()}
				oninput={(value) => studio.shape(track.id, { [knob.id]: value }, false)}
			/>
		{/each}
		<Knob
			label="Octave"
			value={patch.oct}
			min={-2}
			max={2}
			step={1}
			bipolar
			text={octaves}
			rest={0}
			onstart={() => studio.mark()}
			oninput={(oct) => studio.shape(track.id, { oct }, false)}
		/>
	</div>
</div>

<style>
	.sound {
		display: grid;
		gap: 14px;
		min-width: 0;
	}

	.knobs {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(72px, 1fr));
		gap: 14px 6px;
		padding: 12px 8px;
		background: var(--well);
		border: var(--edge) solid var(--well-edge);
		border-radius: var(--radius-control);
	}
</style>
