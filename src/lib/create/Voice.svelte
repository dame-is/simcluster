<!--
  The voice on the music board in the Create room: one take from the microphone,
  as long as the tape goes round once. Pressing the cap asks the browser for
  the microphone, counts a bar in, plays the tape and records over it. The
  take stays in this browser: it is never in a link, in the rooms space or
  on anyone's server (./takes.ts).
-->
<script lang="ts">
	import Glyph from './Glyph.svelte';
	import Knob from './Knob.svelte';
	import Section from './Section.svelte';
	import { studio } from './studio.svelte.ts';
	import type { Track } from './tape.ts';

	let { track }: { track: Track } = $props();

	const taking = $derived(studio.taking === track.id);
	const peaks = $derived(track.peaks ?? []);
	const early = (ms: number) => `${ms} thousandths of a second early`;
</script>

<Section name="Take">
	<div class="take">
		<div class="wave cr-well" data-taking={taking || undefined} aria-hidden="true">
			{#if peaks.length}
				{#each peaks as peak, i (i)}
					<i style:--peak={peak}></i>
				{/each}
			{:else}
				<span class="mono cr-name">{taking ? 'Recording' : 'No take yet'}</span>
			{/if}
		</div>
		<div class="cr-row">
			<button
				class="cr-cap"
				data-kind="danger"
				type="button"
				aria-pressed={taking}
				disabled={!!studio.taking && !taking}
				onclick={() => studio.take(track.id)}
			>
				<Glyph name={taking ? 'stop' : 'mic'} />
				{taking ? 'Stop' : track.take ? 'Record it again' : 'Record a take'}
			</button>
			<Knob
				label="Earlier"
				value={track.nudge ?? 60}
				min={0}
				max={300}
				step={5}
				text={early}
				rest={60}
				onstart={() => studio.mark()}
				oninput={(nudge) => studio.tune(track.id, { nudge }, false)}
			/>
		</div>
		<p class="small muted">
			One pass of the tape, after a bar’s count. It stays in this browser, and a link to the tape
			leaves it behind. A microphone hears a little late, so the take starts a moment early: turn
			Earlier until it sits on the beat. Headphones keep the tape out of the take.
		</p>
	</div>
</Section>

<style>
	.take {
		display: grid;
		gap: 12px;
		min-width: 0;
	}

	.wave {
		display: flex;
		gap: 1px;
		align-items: center;
		justify-content: center;
		height: 84px;
		padding: 0 8px;
		overflow: hidden;
	}

	.wave i {
		flex: 1 1 0;
		min-width: 1px;
		height: calc(4px + var(--peak) * 68px);
		background: var(--ink);
		border-radius: 1px;
	}

	.wave[data-taking] {
		border-color: var(--danger);
	}

	p {
		max-width: 68ch;
	}
</style>
