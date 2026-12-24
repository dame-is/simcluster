<!--
  One module in the rack on the music board in the Create room: a track of the
  tape, with the instrument that plays it. Its heading is always there: a
  light, its name, what is on it drawn small, a meter, its level, and the
  caps that silence it or play it alone. Pressing the heading unfolds the
  instrument under it, and pressing it again puts it away, so a board of
  eight modules can be a short list or one instrument at a time.

  A module wears one of the palette's four inks, and everything in it is
  tinted from that. The light is lit on the module the keyboard plays: the
  one last opened or touched.
-->
<script lang="ts">
	import { fold } from '#lib/ui/motion.ts';
	import Channel from './Channel.svelte';
	import Glyph, { type GlyphName } from './Glyph.svelte';
	import Knob from './Knob.svelte';
	import Lane from './Lane.svelte';
	import Meter from './Meter.svelte';
	import Pads from './Pads.svelte';
	import Section from './Section.svelte';
	import Steps from './Steps.svelte';
	import Strings from './Strings.svelte';
	import { studio } from './studio.svelte.ts';
	import Synth from './Synth.svelte';
	import { KINDS, LIMITS, type Track } from './tape.ts';
	import Theremin from './Theremin.svelte';
	import Voice from './Voice.svelte';

	let { track }: { track: Track } = $props();

	const id = $props.id();
	const open = $derived(studio.isOpen(track.id));
	const armed = $derived(studio.armed === track.id);
	/** Whether another module is playing alone, and this one is quiet for it. */
	const hushed = $derived(
		track.mute || (!track.solo && studio.tape.tracks.some((other) => other.solo))
	);
	const glyph = $derived<GlyphName>(
		track.kind === 'synth' && (track.patch?.oct ?? 0) < 0 ? 'bass' : track.kind
	);
	const empty = $derived(!track.notes.length && !track.sweeps?.length && !track.take);
	const share = (value: number) => `${value} in 100`;

	let mixing = $state(false);
	/** How many times the dice have been rolled, so that they tumble afresh each time. */
	let rolls = $state(0);
	/** Asked once before a module is taken off the board, since its part goes with it. */
	let sure = $state(false);
</script>

<article
	class="module cr-inked"
	data-open={open || undefined}
	data-armed={armed || undefined}
	data-hushed={hushed || undefined}
	style:--ink="var(--data-{track.ink})"
	style:--on-ink="var(--on-data-{track.ink})"
	onpointerdowncapture={() => (studio.armed = track.id)}
	onfocusin={() => (studio.armed = track.id)}
>
	<header>
		<button
			class="head"
			type="button"
			aria-expanded={open}
			aria-controls="{id}-body"
			onclick={() => studio.fold(track.id)}
		>
			<span class="turn"><Glyph name="chevron" size={14} /></span>
			<i class="cr-led" data-on={armed || undefined}></i>
			<span class="kind"><Glyph name={glyph} size={18} /></span>
			<span class="name">{track.name}</span>
		</button>
		<div class="strip"><Lane {track} tape={studio.tape} /></div>
		<div class="side">
			<Meter id={track.id} />
			<span class="level">
				<Knob
					label="{track.name}: level"
					value={track.level}
					text={share}
					rest={80}
					size={34}
					named={false}
					onstart={() => studio.mark()}
					oninput={(level) => studio.tune(track.id, { level }, false)}
				/>
			</span>
			<button
				class="cr-cap mono"
				data-size="icon"
				type="button"
				aria-pressed={track.mute}
				aria-label="Mute {track.name}"
				title="Mute"
				onclick={() => studio.tune(track.id, { mute: !track.mute })}
			>
				M
			</button>
			<button
				class="cr-cap mono"
				data-size="icon"
				type="button"
				aria-pressed={track.solo}
				aria-label="Play {track.name} alone"
				title="Play alone"
				onclick={() => studio.tune(track.id, { solo: !track.solo })}
			>
				S
			</button>
		</div>
	</header>

	{#if open}
		<div class="body" id="{id}-body" transition:fold>
			<div class="inner">
				{#if track.kind === 'drums'}
					<Steps {track} />
				{:else if track.kind === 'synth'}
					<Synth {track} />
				{:else if track.kind === 'strings'}
					<Strings {track} />
				{:else if track.kind === 'theremin'}
					<Theremin {track} />
				{:else if track.kind === 'pads'}
					<Pads {track} />
				{:else}
					<Voice {track} />
				{/if}

				<Section name="Mix and module" bind:open={mixing}>
					<div class="mix">
						<Channel {track} />
						<label class="cr-set">
							<span class="cr-name mono">Name</span>
							<input
								class="field"
								type="text"
								maxlength={LIMITS.name}
								value={track.name}
								onfocus={() => studio.mark()}
								oninput={(event) =>
									studio.tune(track.id, { name: event.currentTarget.value }, false)}
								onblur={(event) => {
									// A module is never left with no name: it takes its kind's.
									if (!event.currentTarget.value.trim()) {
										studio.tune(track.id, { name: KINDS[track.kind].name }, false);
									}
								}}
							/>
						</label>
					</div>
				</Section>

				<footer>
					{#if track.kind !== 'voice'}
						<button
							class="cr-cap"
							type="button"
							onclick={() => {
								rolls++;
								studio.roll(track.id);
							}}
						>
							{#key rolls}
								<span class="die" data-rolled={rolls > 0 || undefined}><Glyph name="dice" /></span>
							{/key}
							Roll a part
						</button>
						<button
							class="cr-cap"
							type="button"
							disabled={empty}
							onclick={() => studio.clear(track.id)}
						>
							<Glyph name="clear" /> Clear
						</button>
					{/if}
					<span class="gap"></span>
					{#if sure}
						<span class="small muted">Take it off the board?</span>
						<button
							class="cr-cap"
							data-kind="danger"
							type="button"
							onclick={() => studio.remove(track.id)}
						>
							Take it off
						</button>
						<button class="cr-cap" type="button" onclick={() => (sure = false)}>Keep it</button>
					{:else}
						<button
							class="cr-cap"
							type="button"
							onclick={() => (empty ? studio.remove(track.id) : (sure = true))}
						>
							<Glyph name="x" /> Remove
						</button>
					{/if}
				</footer>
			</div>
		</div>
	{/if}
</article>

<style>
	.module {
		container-type: inline-size;
		min-width: 0;
		background: color-mix(in srgb, var(--ink) 6%, var(--bg-elevated));
		border: var(--edge) solid color-mix(in srgb, var(--ink) 34%, var(--border-strong));
		border-left: 6px solid var(--ink);
		border-radius: var(--radius-card);
		transition: border-color var(--motion-quick) var(--ease-soft);
	}

	header {
		display: grid;
		grid-template-columns: minmax(150px, 220px) minmax(60px, 1fr) auto;
		gap: 12px;
		align-items: center;
		padding: 8px 10px 8px 6px;
	}

	.head {
		display: flex;
		gap: 8px;
		align-items: center;
		min-width: 0;
		min-height: 44px;
		padding: 0 4px;
		font: inherit;
		color: inherit;
		text-align: left;
		cursor: pointer;
		background: none;
		border: 0;
		border-radius: var(--radius-control);
	}

	.turn {
		display: grid;
		color: var(--text-tertiary);
		transition: rotate var(--motion-quick) var(--ease-soft);
	}

	.module[data-open] .turn {
		rotate: 90deg;
	}

	.kind {
		display: grid;
		color: var(--ink);
	}

	.name {
		min-width: 0;
		overflow: hidden;
		font-weight: 700;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.strip {
		min-width: 0;
		transition: opacity var(--motion-quick) var(--ease-soft);
	}

	/* Silenced, or quiet while another plays alone: what is on it is drawn fainter. */
	.module[data-hushed] .strip {
		opacity: 0.4;
	}

	.side {
		display: flex;
		gap: 8px;
		align-items: center;
	}

	.side .cr-cap {
		--lift: 2px;

		min-width: 32px;
		min-height: 32px;
		font-size: calc(0.8rem * var(--mono-scale));
	}

	.side .cr-cap[data-size='icon'] {
		width: 32px;
	}

	.level {
		display: grid;
	}

	.body {
		min-width: 0;
	}

	.inner {
		display: grid;
		min-width: 0;
		padding: 0 12px 12px 10px;
	}

	.mix {
		display: flex;
		flex-wrap: wrap;
		gap: 12px 18px;
		align-items: start;
	}

	.mix .field {
		width: min(220px, 60cqi);
		min-height: 36px;
	}

	footer {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		align-items: center;
		padding-top: 12px;
		border-top: var(--edge) solid color-mix(in srgb, var(--ink) 22%, var(--border-medium));
	}

	.gap {
		flex: 1;
	}

	.die {
		display: grid;
	}

	/* The dice tumble once each time they are rolled. */
	.die[data-rolled] {
		animation: tumble 380ms var(--ease-soft);
	}

	@keyframes tumble {
		from {
			rotate: -200deg;
			scale: 0.7;
		}
	}

	@media (pointer: coarse) {
		.side .cr-cap {
			min-width: 40px;
			min-height: 40px;
		}

		.side .cr-cap[data-size='icon'] {
			width: 40px;
		}
	}

	/* Narrow: the name and the caps on one line, and what is on the track under them. */
	@container (max-width: 560px) {
		header {
			grid-template-columns: minmax(0, 1fr) auto;
			gap: 6px 8px;
		}

		.strip {
			grid-row: 2;
			grid-column: 1 / -1;
			padding-left: 4px;
		}

		.side :global(.meter) {
			display: none;
		}

		.inner {
			padding: 0 8px 10px;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.module,
		.turn,
		.strip {
			transition: none;
		}

		.die[data-rolled] {
			animation: none;
		}
	}
</style>
