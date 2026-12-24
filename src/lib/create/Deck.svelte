<!--
  The deck at the head of the music board in the Create room: the tape itself.
  Two reels turn while it plays, and the tape winds from one to the other
  as the loop goes by. Between them a display says the tape's name, where
  in it the sound is, and anything the board has to say, and under them is
  a drawer of the tape's settings: its key and scale, how many bars it is,
  its swing, and where notes played by hand land.

  The bar under the deck is the transport (play, record, the click, undo and
  Save) with the tempo and the ways to the member's tapes and to sharing. In
  a wide window it stays under the room's name as the rack scrolls, so the
  tape can be started and stopped from any module. On a phone the transport
  is on the dock at the foot of the screen (src/lib/ui/DockTools.svelte),
  under the thumb whichever module is open.

  Save puts the tape on the group's shelf (./group.svelte.ts), and its cap
  says Saved while the one on the shelf is as the tape is here. There is no
  other saving: the browser holds on to an unsaved tape so that it is not
  lost (./studio.svelte.ts), and says nothing of it.

  ./Studio.svelte draws this above the rack and owns the two sheets its caps
  ask for.
-->
<script lang="ts">
	import { fold } from '#lib/ui/motion.ts';
	import DockTools from '#lib/ui/DockTools.svelte';
	import { display } from '#lib/ui/screen.svelte.ts';
	import Switch from '#lib/ui/Switch.svelte';
	import { beatText } from './clock.ts';
	import Glyph from './Glyph.svelte';
	import { groupShelf } from './group.svelte.ts';
	import Knob from './Knob.svelte';
	import Meter from './Meter.svelte';
	import { SNAPS, type Snap } from './shelf.ts';
	import { studio } from './studio.svelte.ts';
	import {
		BARS,
		LIMITS,
		NOTE_NAMES,
		SCALE_IDS,
		SCALES,
		summary,
		type Bars,
		type ScaleId
	} from './tape.ts';

	let { onshelf, onshare }: { onshelf: () => void; onshare: () => void } = $props();

	const tape = $derived(studio.tape);
	const saved = $derived(groupShelf.saved);

	/** What the display's second line says: the board's word, the count, the place, or the tape in short. */
	const line = $derived.by(() => {
		if (studio.said) return studio.said;
		if (studio.count) return 'Counting in';
		if (studio.taking) return 'Recording your voice';
		if (studio.recording) return 'Recording: play, and it is written down';
		if (studio.visiting && studio.guest) return `From the group’s shelf, by ${studio.guest.by}`;
		if (studio.visiting) return 'From a link';
		return summary(tape);
	});

	const bars = BARS.map((count) => ({
		id: String(count) as `${Bars}`,
		name: count === 1 ? '1 bar' : `${count} bars`
	}));
	const snaps = SNAPS.map((snap) => ({ id: String(snap.id) as `${Snap}`, name: snap.name }));

	/** Whether the drawer of settings is out: by default in a wide window, where there is room. */
	let chosen = $state<boolean | null>(null);
	const drawer = $derived(chosen ?? !display.phone);
	const id = $props.id();

	const pace = (bpm: number) => `${bpm} beats a minute`;
	const lilt = (swing: number) => (swing ? `${swing} in 100` : 'Straight');
</script>

{#snippet transport()}
	<div class="cr-tools" style:--beat="{(60 / tape.bpm).toFixed(3)}s">
		<button
			class="cr-cap play"
			type="button"
			aria-pressed={studio.playing}
			aria-keyshortcuts="Space"
			title="Play the tape, or stop it (Space)"
			onclick={() => studio.playOrStop()}
		>
			<Glyph name={studio.playing ? 'stop' : 'play'} />
			<span>{studio.playing ? 'Stop' : 'Play'}</span>
		</button>
		<button
			class="cr-cap rec"
			data-kind="danger"
			type="button"
			aria-pressed={studio.recording}
			aria-keyshortcuts="R"
			title="Record what is played on the open module (R)"
			onclick={() => studio.record()}
		>
			<Glyph name="record" />
			<span class="word">Record</span>
		</button>
		<button
			class="cr-cap"
			data-size="icon"
			type="button"
			aria-pressed={studio.shelf.click}
			aria-label="Click"
			title="A click on every beat while the tape plays"
			onclick={() => studio.setClick(!studio.shelf.click)}
		>
			<Glyph name="click" />
		</button>
		<button
			class="cr-cap"
			data-size="icon"
			type="button"
			disabled={!studio.canUndo}
			aria-label="Undo"
			title="Undo the last change to the tape"
			onclick={() => studio.undo()}
		>
			<Glyph name="undo" />
		</button>
		<button
			class="cr-cap save"
			type="button"
			aria-label={saved ? 'Saved to the group’s shelf' : 'Save the tape to the group’s shelf'}
			aria-keyshortcuts="Meta+S Control+S"
			title="Save the tape to the group’s shelf"
			onclick={() => groupShelf.save()}
		>
			<Glyph name={saved ? 'check' : 'save'} />
			<span class="word">{saved ? 'Saved' : 'Save'}</span>
		</button>
		{#if display.phone}
			<span class="mono at" aria-hidden="true">
				{studio.count ? `−${studio.count}` : studio.step < 0 ? '1.1' : beatText(studio.step)}
			</span>
		{/if}
	</div>
{/snippet}

<section
	class="deck"
	aria-label="The tape"
	data-playing={studio.playing || undefined}
	data-recording={studio.recording || undefined}
	style:--turn="{(240 / tape.bpm).toFixed(2)}s"
>
	<i class="cr-screw tl"></i><i class="cr-screw tr"></i>
	<i class="cr-screw bl"></i><i class="cr-screw br"></i>

	<div class="window">
		{#each ['from', 'to'] as side (side)}
			<span class="reel" data-side={side} aria-hidden="true">
				<i class="wound"></i>
				<svg viewBox="0 0 40 40">
					<circle class="rim" cx="20" cy="20" r="17" />
					<circle class="hole" cx="20" cy="9" r="3.4" />
					<circle class="hole" cx="29.5" cy="25.5" r="3.4" />
					<circle class="hole" cx="10.5" cy="25.5" r="3.4" />
					<circle class="hub" cx="20" cy="20" r="3" />
				</svg>
			</span>
		{/each}
		<div class="lcd">
			<input
				class="title"
				type="text"
				aria-label="The tape's name"
				maxlength={LIMITS.name}
				value={tape.name}
				onfocus={() => studio.mark()}
				oninput={(event) => studio.set({ name: event.currentTarget.value }, false)}
				onblur={(event) => {
					if (!event.currentTarget.value.trim()) studio.set({ name: 'Untitled tape' }, false);
				}}
			/>
			<p class="mono line" aria-live="polite">{line}</p>
		</div>
		<span class="mono counter" aria-hidden="true" data-count={studio.count || undefined}>
			{#if studio.count}
				{#key studio.count}<b class="count">{studio.count}</b>{/key}
			{:else}
				{studio.step < 0 ? '1.1' : beatText(studio.step)}
			{/if}
		</span>
	</div>

	<div class="drawer" data-open={drawer || undefined}>
		<button
			class="pull"
			type="button"
			aria-expanded={drawer}
			aria-controls="{id}-drawer"
			onclick={() => (chosen = !drawer)}
		>
			<span class="turn"><Glyph name="chevron" size={14} /></span>
			<span class="cr-name mono">Key, length and feel</span>
		</button>
		{#if drawer}
			<div class="settings" id="{id}-drawer" transition:fold>
				<div class="cr-row">
					<label class="cr-set">
						<span class="cr-name mono">Key</span>
						<select
							class="field"
							value={String(tape.key)}
							onchange={(event) => studio.set({ key: Number(event.currentTarget.value) })}
						>
							{#each NOTE_NAMES as name, i (name)}
								<option value={String(i)}>{name}</option>
							{/each}
						</select>
					</label>
					<label class="cr-set">
						<span class="cr-name mono">Scale</span>
						<select
							class="field"
							value={tape.scale}
							onchange={(event) => studio.set({ scale: event.currentTarget.value as ScaleId })}
						>
							{#each SCALE_IDS as scale (scale)}
								<option value={scale}>{SCALES[scale].name}</option>
							{/each}
						</select>
					</label>
					<div class="cr-set">
						<span class="cr-name mono" id="{id}-bars">Length</span>
						<Switch
							options={bars}
							value={String(tape.bars) as `${Bars}`}
							pick={(count) => studio.setBars(Number(count) as Bars)}
							labelledby="{id}-bars"
						/>
					</div>
					<div class="cr-set">
						<span class="cr-name mono" id="{id}-snap">Played notes land on</span>
						<Switch
							options={snaps}
							value={String(studio.shelf.snap) as `${Snap}`}
							pick={(snap) => studio.setSnap(Number(snap) as Snap)}
							labelledby="{id}-snap"
						/>
					</div>
					<Knob
						label="Swing"
						value={tape.swing}
						min={LIMITS.swing[0]}
						max={LIMITS.swing[1]}
						text={lilt}
						caption={tape.swing ? `Swing ${tape.swing}` : 'No swing'}
						rest={0}
						onstart={() => studio.mark()}
						oninput={(swing) => studio.set({ swing }, false)}
					/>
				</div>
			</div>
		{/if}
	</div>
</section>

<div
	class="bar"
	role="group"
	aria-label="Playing the tape"
	data-recording={studio.recording || undefined}
>
	<DockTools label="The tape: play, record, click, undo and save">
		{@render transport()}
	</DockTools>
	<span class="tempo">
		<Knob
			label="Tempo"
			value={tape.bpm}
			min={LIMITS.bpm[0]}
			max={LIMITS.bpm[1]}
			text={pace}
			size={38}
			named={false}
			rest={96}
			onstart={() => studio.mark()}
			oninput={(bpm) => studio.set({ bpm }, false)}
		/>
		<span class="mono bpm"><b>{tape.bpm}</b> bpm</span>
	</span>
	<span class="out"><Meter steps={10} /></span>
	<span class="gap"></span>
	<button class="cr-cap" type="button" aria-haspopup="dialog" onclick={onshelf}>
		<Glyph name="shelf" /> Tapes
	</button>
	<button class="cr-cap" type="button" aria-haspopup="dialog" onclick={onshare}>
		<Glyph name="share" /> Share
	</button>
</div>

<style>
	.deck {
		position: relative;
		container-type: inline-size;
		display: grid;
		gap: 12px;
		min-width: 0;
		padding: 18px 18px 4px;
		background: var(--plate);
		border: var(--edge) solid var(--plate-edge);
		border-radius: var(--radius-card);
	}

	.cr-screw.tl {
		top: 5px;
		left: 5px;
	}

	.cr-screw.tr {
		--turn: -20deg;

		top: 5px;
		right: 5px;
	}

	.cr-screw.bl {
		--turn: 80deg;

		bottom: 5px;
		left: 5px;
	}

	.cr-screw.br {
		--turn: 10deg;

		right: 5px;
		bottom: 5px;
	}

	/* ── The window: two reels, and the display between them ── */

	.window {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto auto;
		gap: 14px;
		align-items: center;
		padding: 10px 14px;
		background: var(--well);
		border: var(--edge) solid var(--well-edge);
		border-radius: var(--radius-control);
	}

	.reel {
		position: relative;
		display: grid;
		place-items: center;
		width: 64px;
		height: 64px;
	}

	.reel[data-side='to'] {
		grid-column: 3;
		grid-row: 1;
	}

	/* The tape wound on a reel: a disc that shrinks on one side and grows on the other as the loop goes by. */
	.wound {
		position: absolute;
		inset: 0;
		background: color-mix(in srgb, var(--ink) 38%, var(--well));
		border-radius: 50%;
		scale: calc(0.74 + (1 - var(--through, 0)) * 0.26);
	}

	.reel[data-side='to'] .wound {
		scale: calc(0.74 + var(--through, 0) * 0.26);
	}

	.reel svg {
		position: relative;
		width: 62%;
		height: 62%;
	}

	.rim {
		fill: var(--cap);
		stroke: var(--cap-edge);
		stroke-width: 1.5;
	}

	.hole {
		fill: var(--well);
		stroke: var(--cap-edge);
		stroke-width: 1;
	}

	.hub {
		fill: var(--ink);
	}

	.deck[data-playing] .reel svg {
		animation: turn var(--turn) linear infinite;
	}

	@keyframes turn {
		to {
			rotate: 360deg;
		}
	}

	.lcd {
		display: grid;
		grid-column: 2;
		grid-row: 1;
		gap: 2px;
		min-width: 0;
	}

	.title {
		width: 100%;
		min-width: 0;
		padding: 2px 4px;
		margin-left: -4px;
		font: inherit;
		font-family: var(--font-display);
		font-size: 1.25rem;
		font-weight: 700;
		color: var(--text-primary);
		text-overflow: ellipsis;
		background: none;
		border: var(--edge) solid transparent;
		border-radius: var(--radius-control);
	}

	@media (hover: hover) {
		.title:hover {
			border-color: var(--well-edge);
		}
	}

	.title:focus {
		background: var(--bg-elevated);
		border-color: var(--border-strong);
	}

	.line {
		min-height: 1.4em;
		margin: 0;
		overflow: hidden;
		font-size: calc(0.8rem * var(--mono-scale));
		color: var(--text-secondary);
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.deck[data-recording] .line {
		color: var(--danger);
	}

	/* The tape counter: a bar and a beat, or the count before recording. */
	.counter {
		display: grid;
		grid-column: 4;
		grid-row: 1;
		place-items: center;
		min-width: 3.4em;
		height: 44px;
		padding: 0 8px;
		font-size: calc(1.1rem * var(--mono-scale));
		font-variant-numeric: tabular-nums;
		color: var(--text-primary);
		word-spacing: normal;
		background: var(--bg-elevated);
		border: var(--edge) solid var(--well-edge);
		border-radius: var(--radius-control);
	}

	.counter[data-count] {
		color: var(--danger);
		border-color: var(--danger);
	}

	.count {
		font-size: 1.5rem;
		animation: beat 300ms var(--ease-soft);
	}

	@keyframes beat {
		from {
			scale: 1.5;
		}
	}

	/* ── The bar under it ── */

	.bar {
		display: flex;
		flex-wrap: wrap;
		gap: 10px 14px;
		align-items: center;
		min-width: 0;
		padding: 10px 14px 8px;
		background: var(--plate);
		border: var(--edge) solid var(--plate-edge);
		border-radius: var(--radius-card);
	}

	/* In a wide window it stays in view under the room's name while the rack scrolls. */
	@media (min-width: 761px) {
		.bar {
			position: sticky;
			top: var(--room-top);
			z-index: 3;
			box-shadow: 0 6px 0 -3px color-mix(in srgb, var(--plate-edge) 40%, transparent);
		}
	}

	.bar[data-recording] {
		border-color: var(--danger);
	}

	.tempo {
		display: inline-flex;
		gap: 8px;
		align-items: center;
	}

	.bpm {
		min-width: 4.6em;
		font-size: calc(0.8rem * var(--mono-scale));
		font-variant-numeric: tabular-nums;
		color: var(--text-tertiary);
	}

	.bpm b {
		font-size: calc(1rem * var(--mono-scale));
		color: var(--text-primary);
	}

	.cr-tools .cr-cap {
		min-height: 44px;
	}

	.cr-tools .cr-cap[data-size='icon'] {
		width: 44px;
	}

	.play {
		min-width: 96px;
	}

	.rec[aria-pressed='false'] :global(svg) {
		color: var(--danger);
	}

	/* While it records, its light goes on and off in time with the beat. */
	.rec[aria-pressed='true'] :global(svg) {
		animation: blink var(--beat, 0.6s) steps(2, jump-none) infinite;
	}

	@keyframes blink {
		to {
			opacity: 0.35;
		}
	}

	.at {
		min-width: 2.6em;
		margin-left: auto;
		padding-right: 4px;
		font-size: calc(0.95rem * var(--mono-scale));
		font-variant-numeric: tabular-nums;
		color: var(--text-secondary);
		text-align: right;
		word-spacing: normal;
	}

	.out {
		display: grid;
	}

	.gap {
		flex: 1;
	}

	/* ── The drawer of settings ── */

	.drawer {
		min-width: 0;
		border-top: var(--edge) solid color-mix(in srgb, var(--ink) 22%, var(--border-medium));
	}

	.pull {
		display: flex;
		gap: 6px;
		align-items: center;
		width: 100%;
		min-height: 40px;
		padding: 0;
		font: inherit;
		color: inherit;
		text-align: left;
		cursor: pointer;
		background: none;
		border: 0;
	}

	.pull .cr-name {
		color: var(--text-secondary);
	}

	.turn {
		display: grid;
		color: var(--text-tertiary);
		transition: rotate var(--motion-quick) var(--ease-soft);
	}

	.drawer[data-open] .turn {
		rotate: 90deg;
	}

	.settings {
		min-width: 0;
		padding-bottom: 10px;
	}

	.settings .cr-row {
		gap: 14px 22px;
		align-items: end;
	}

	/* On the dock a cap has less room: the words go, and the drawings stay. */
	@media (max-width: 760px) {
		.cr-tools .cr-cap {
			--lift: 2px;

			min-height: 40px;
		}

		.cr-tools .word {
			display: none;
		}

		.rec,
		.save {
			width: 44px;
			padding: 0;
		}

		.play {
			min-width: 88px;
		}

		.deck {
			padding: 16px 12px 6px;
		}

		.bar {
			padding: 8px 10px 6px;
		}

		.out {
			display: none;
		}
	}

	@container (max-width: 520px) {
		.window {
			gap: 8px;
			padding: 8px 10px;
		}

		.reel {
			width: 44px;
			height: 44px;
		}

		.title {
			font-size: 1.05rem;
		}

		.counter {
			display: none;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		/* The reels stand still: the counter and the lit step say where the tape is. */
		.deck[data-playing] .reel svg,
		.count,
		.rec[aria-pressed='true'] :global(svg) {
			animation: none;
		}

		.turn {
			transition: none;
		}
	}
</style>
