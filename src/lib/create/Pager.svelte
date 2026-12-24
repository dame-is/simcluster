<!--
  The way to turn a grid on the music board in the Create room to another stretch
  of the tape: back, forward, and which stretch is in view, as a bar and the
  steps of it. It is not drawn when the whole tape fits in the grid.
-->
<script lang="ts">
	import Glyph from './Glyph.svelte';
	import type { Pages } from './pager.svelte.ts';
	import { STEPS } from './tape.ts';

	let { pages }: { pages: Pages } = $props();

	const bar = $derived(Math.floor(pages.from / STEPS) + 1);
	const first = $derived((pages.from % STEPS) + 1);
	const where = $derived(
		pages.per === STEPS ? `Bar ${bar}` : `Bar ${bar}, ${first} to ${first + pages.per - 1}`
	);
</script>

{#if pages.count > 1}
	<div class="pager" role="group" aria-label="Which part of the tape">
		<button
			class="cr-cap back"
			data-size="icon"
			type="button"
			aria-label="The part before"
			disabled={pages.shown === 0}
			onclick={() => pages.turn(-1)}
		>
			<Glyph name="chevron" size={14} />
		</button>
		<span class="mono where" aria-live="polite">{where}</span>
		<button
			class="cr-cap"
			data-size="icon"
			type="button"
			aria-label="The part after"
			disabled={pages.shown === pages.count - 1}
			onclick={() => pages.turn(1)}
		>
			<Glyph name="chevron" size={14} />
		</button>
	</div>
{/if}

<style>
	.pager {
		display: inline-flex;
		gap: 8px;
		align-items: center;
	}

	.back :global(svg) {
		rotate: 180deg;
	}

	.where {
		min-width: 7.5em;
		font-size: calc(0.8rem * var(--mono-scale));
		color: var(--text-secondary);
		text-align: center;
	}

	.pager .cr-cap {
		--lift: 2px;

		min-width: 30px;
		min-height: 30px;
	}

	.pager .cr-cap[data-size='icon'] {
		width: 30px;
	}

	@media (pointer: coarse) {
		.pager .cr-cap {
			min-width: 40px;
			min-height: 40px;
		}

		.pager .cr-cap[data-size='icon'] {
			width: 40px;
		}
	}
</style>
