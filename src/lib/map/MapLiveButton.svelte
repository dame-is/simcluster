<!--
  The live layer's place in the map's header: a short button saying it is
  live, with how many members are active now, in place of the line that
  says what other layers draw. It opens a small box with where the
  listening stands, the pulse and whether it is stale, a way to pause, the
  way to the replay of the past week, and a way back to the mutuals.

  The box is a popover (the site's header opens its own the same way), so
  Escape or a press anywhere else puts it away.
-->
<script lang="ts">
	import type { Pulse } from '#lib/simcluster/client.ts';
	import { fmt } from '#lib/map/format.ts';
	import { streamText, type StreamState } from '#lib/map/live.ts';

	let {
		id,
		stream,
		paused,
		pulse,
		pulseError,
		listened,
		gapped,
		heard,
		onPause,
		onReplay,
		onLeave
	}: {
		/** The box's id, unique on the page. */
		id: string;
		stream: StreamState;
		paused: boolean;
		pulse: Pulse | null;
		pulseError: string | null;
		/** How long the page has listened, in milliseconds. */
		listened: number;
		gapped: boolean;
		/** How many interactions between accounts on the map have been heard. */
		heard: number;
		onPause: (on: boolean) => void;
		/** Go to the replay of the past week. */
		onReplay: () => void;
		onLeave: () => void;
	} = $props();

	let button = $state<HTMLElement>();
	let box = $state<HTMLElement>();

	// The box opens under the button, kept inside the window.
	function anchor() {
		if (!button || !box) return;
		const at = button.getBoundingClientRect();
		const width = Math.min(320, window.innerWidth - 16);
		const left = Math.max(8, Math.min(at.left, window.innerWidth - width - 8));
		box.style.setProperty('--x', `${Math.round(left)}px`);
		box.style.setProperty('--y', `${Math.round(at.bottom + 6)}px`);
		box.style.setProperty('--w', `${Math.round(width)}px`);
	}

	const stale = $derived(pulse !== null && !pulse.fresh);
	const look = $derived(stale && stream === 'live' ? 'stale' : stream);
	const said = $derived(
		[
			'Live',
			stream === 'trouble'
				? 'can’t reach Jetstream'
				: stream === 'paused' || stream === 'off'
					? 'paused'
					: stream === 'connecting'
						? 'connecting'
						: 'listening',
			pulse ? `${fmt(pulse.active)} active now${stale ? ', stale' : ''}` : null
		]
			.filter(Boolean)
			.join(', ')
	);
	const time = (at: number) =>
		new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
</script>

<button
	bind:this={button}
	type="button"
	class="pill nx-live-button"
	data-state={look}
	popovertarget={id}
	aria-label="{said}. Details"
	title="Details and pause"
>
	<i aria-hidden="true"></i>
	<span>Live</span>
	{#if pulse}
		<span class="mono nx-live-n" aria-hidden="true">{fmt(pulse.active)}</span>
	{/if}
</button>

<div {id} class="nx-live-pop" popover bind:this={box} onbeforetoggle={anchor}>
	<p class="mono nx-live-line" data-state={look}>
		<i aria-hidden="true"></i>
		<span>{streamText(stream, listened, gapped)}</span>
	</p>
	<p class="nx-text">
		{fmt(heard)}
		{heard === 1 ? 'interaction' : 'interactions'} heard between accounts on the map.
	</p>
	{#if pulse}
		<p class="nx-text">
			<strong class="mono">{fmt(pulse.active)}</strong> of {fmt(pulse.members)} members made a record
			in the last {pulse.minutes} minutes, as counted by the cluster’s database.
		</p>
		{#if stale}
			<p class="nx-hint nx-stale">
				Stale: the database hasn’t heard from its stream for more than three minutes, so this count
				may be lower than it should be.
			</p>
		{/if}
		{#if pulseError}
			<p class="nx-hint">Read at {time(pulse.at)}: the last try to read it again failed.</p>
		{/if}
	{:else if pulseError}
		<p class="nx-hint">{pulseError}</p>
	{/if}
	<div class="nx-live-actions">
		<button type="button" class="btn" data-size="small" onclick={() => onPause(!paused)}>
			{paused ? 'Resume' : 'Pause'}
		</button>
		<button type="button" class="btn" data-size="small" onclick={onReplay}>
			Replay the past week
		</button>
		<button type="button" class="btn" data-size="small" onclick={onLeave}>Leave live</button>
	</div>
</div>
