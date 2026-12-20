<script lang="ts">
	import { clock } from '#lib/data/clock.svelte.ts';
	import { timeAgo } from '#lib/data/text.ts';
	import type { Author } from '#lib/data/types.ts';

	/** Who wrote something and how long ago, in one line. */
	let { by, at }: { by: Author; at: number } = $props();
</script>

<span class="byline">
	<strong>{by.name}</strong>
	<time class="mono" datetime={new Date(at).toISOString()} title={new Date(at).toLocaleString()}>
		{timeAgo(at, clock.now)}
	</time>
</span>

<style>
	.byline {
		display: inline-flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 8px;
		font-size: 0.9rem;
	}

	time {
		color: var(--text-tertiary);
	}
</style>
