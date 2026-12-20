<script lang="ts">
	import { period, SPANS } from './period.svelte.ts';

	/** The two stretches of time the Arcade's boards can count, as a pair of buttons. */
</script>

<div class="spans" role="group" aria-label="Which scores count">
	{#each SPANS as span (span.id)}
		<button
			class="btn"
			data-size="small"
			type="button"
			aria-pressed={period.span === span.id}
			onclick={() => (period.span = span.id)}
		>
			{span.name}
		</button>
	{/each}
</div>

<style>
	.spans {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
</style>
