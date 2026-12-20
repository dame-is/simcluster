<!--
  The day layer's place in the map's header: a short button with the day
  shown, in place of the line that says what other layers draw. It opens a
  small box with what the arrows count that day, the totals, which sample's
  communities they are drawn between, the days either side, and a way back
  to the mutuals. A popover, like the live layer's button
  (MapLiveButton.svelte), so Escape or a press elsewhere puts it away.
-->
<script lang="ts">
	import { cap, day, shortDay } from '#lib/map/format.ts';
	import { dayCount, shareText, type DayChoice } from '#lib/map/networkDays.ts';
	import { hang } from '#lib/map/pop.ts';

	let {
		id,
		phase,
		shown,
		choice,
		words,
		total,
		between,
		error,
		sampleTitle,
		gathered,
		before,
		after,
		onDay,
		onRetry,
		onLeave
	}: {
		/** The box's id, unique on the page. */
		id: string;
		/** Reading the counts, drawn, failed, or no whole day counted yet. */
		phase: 'reading' | 'ready' | 'error' | 'none';
		/** The day shown (YYYY-MM-DD, UTC), once the days are read. */
		shown: string | null;
		choice: DayChoice;
		/** What is counted, in the plural: "interactions", "likes". */
		words: string;
		/** The day's count inside the cluster, and how many of those were between two communities. */
		total: number | null;
		between: number | null;
		error: string | null;
		sampleTitle: string;
		/** When the sample whose communities are drawn was read (YYYY-MM-DD). */
		gathered: string;
		/** The days with counts either side of the one shown. */
		before: string | null;
		after: string | null;
		onDay: (day: string) => void;
		onRetry: () => void;
		onLeave: () => void;
	} = $props();

	let button = $state<HTMLElement>();
	let box = $state<HTMLElement>();

	const said = $derived(
		phase === 'ready' && shown
			? `Day: ${words} on ${day(shown)}`
			: phase === 'error'
				? 'Day: the counts didn’t load'
				: phase === 'none'
					? 'Day: no day counted yet'
					: 'Day: reading the counts'
	);
	const short = $derived(
		phase === 'ready' && shown
			? shortDay(shown)
			: phase === 'error'
				? 'didn’t load'
				: phase === 'none'
					? 'none yet'
					: '…'
	);
</script>

<button
	bind:this={button}
	type="button"
	class="pill nx-head-button nx-day-button"
	data-state={phase}
	popovertarget={id}
	aria-label="{said}. Details"
	title="Details, and the days either side"
>
	<span>Day</span>
	<span class="mono nx-head-n" aria-hidden="true">{short}</span>
</button>

<div {id} class="nx-head-pop" popover bind:this={box} onbeforetoggle={() => hang(button, box)}>
	<p class="mono nx-head-line">
		{#if shown && phase !== 'none'}
			{cap(words)} on {day(shown)}, a whole day in UTC
		{:else if phase === 'none'}
			No whole day counted yet
		{:else if phase === 'error'}
			The day’s counts didn’t load
		{:else}
			Reading the day’s counts…
		{/if}
	</p>
	{#if phase === 'ready' && total !== null && between !== null}
		<p class="nx-text">
			{dayCount(choice, total)} inside the cluster, {total ? shareText(between / total) : '0%'} of them
			between communities.
		</p>
	{:else if phase === 'none'}
		<p class="nx-text">The cluster’s database counts each UTC day once it is over.</p>
	{/if}
	{#if error}
		<p class="nx-hint">{error}</p>
	{/if}
	<p class="nx-hint">
		Drawn between the communities of the {sampleTitle} sample, read on {day(gathered)}.
	</p>
	<div class="nx-head-actions">
		<!-- The days either side, when there are any: an end of the list says so on its button. -->
		{#if before || after}
			<button
				type="button"
				class="btn"
				data-size="small"
				disabled={!before}
				aria-label={before ? `The day before: ${day(before)}` : undefined}
				onclick={() => before && onDay(before)}
			>
				{before ? `← ${shortDay(before)}` : 'No earlier day'}
			</button>
			<button
				type="button"
				class="btn"
				data-size="small"
				disabled={!after}
				aria-label={after ? `The day after: ${day(after)}` : undefined}
				onclick={() => after && onDay(after)}
			>
				{after ? `${shortDay(after)} →` : 'No later day'}
			</button>
		{/if}
		{#if phase === 'error'}
			<button type="button" class="btn" data-size="small" onclick={onRetry}>Try again</button>
		{/if}
		<button type="button" class="btn" data-size="small" onclick={onLeave}>Leave the day</button>
	</div>
</div>
