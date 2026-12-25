<script lang="ts">
	import type { Snippet } from 'svelte';
	import { graphemes } from '#lib/data/text.ts';
	import { pairwise } from './pairwise.svelte.ts';
	import { MODES, NOTE_CHARS, type Mode } from './room.ts';

	/**
	 * What someone would love to talk about and how they would meet, for
	 * joining the circle and for changing it later. `children` is the row of
	 * buttons under it.
	 */
	let {
		onsubmit,
		children
	}: {
		onsubmit: () => void;
		children: Snippet;
	} = $props();

	const uid = $props.id();
	const left = $derived(NOTE_CHARS - graphemes(pairwise.note));

	function toggle(mode: Mode) {
		const had = pairwise.modes.includes(mode);
		pairwise.modes = had ? pairwise.modes.filter((one) => one !== mode) : [...pairwise.modes, mode];
		pairwise.save();
	}
</script>

<form
	class="form"
	onsubmit={(event) => {
		event.preventDefault();
		onsubmit();
	}}
>
	<label class="label" for="{uid}-note">What would you love to talk about?</label>
	<textarea
		class="field"
		id="{uid}-note"
		rows="3"
		placeholder="Birding in the city, and how people get into it later in life."
		aria-describedby="{uid}-about"
		aria-invalid={left < 0 ? true : undefined}
		bind:value={pairwise.note}
		oninput={() => pairwise.save()}></textarea>
	<p class="small muted about" id="{uid}-about">
		<span>Whoever you’re introduced to reads this before they know who you are.</span>
		{#if left <= 60}
			<span class="mono" data-over={left < 0 ? '' : undefined}>
				{left < 0 ? `${-left} too long` : `${left} left`}
			</span>
		{/if}
	</p>
	<div class="modes" role="group" aria-labelledby="{uid}-modes">
		<p class="label" id="{uid}-modes">Up for</p>
		<div class="row">
			{#each MODES as mode (mode.id)}
				<button
					class="btn"
					data-size="small"
					type="button"
					aria-pressed={pairwise.modes.includes(mode.id)}
					onclick={() => toggle(mode.id)}
				>
					{mode.name}
				</button>
			{/each}
		</div>
	</div>
	{#if pairwise.problem}
		<p class="problem" role="alert">{pairwise.problem}</p>
	{/if}
	{@render children()}
</form>

<style>
	.form {
		display: grid;
		gap: 6px;
		max-width: 620px;
	}

	.about {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: 0 12px;
	}

	.about [data-over],
	.problem {
		color: var(--danger);
	}

	.modes {
		margin-top: 10px;
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}

	.problem {
		margin-top: 4px;
	}
</style>
