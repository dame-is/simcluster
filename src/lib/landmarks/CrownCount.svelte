<script lang="ts">
	import { subColor, subroomById } from '#lib/rooms.ts';
	import Crown from './Crown.svelte';

	/** How many times an account has been Top Chicken: a small crown and the count, in Top Chicken's ink. */
	let { count, size = 11 }: { count: number; size?: number } = $props();

	const words = $derived(`Top Chicken ${count === 1 ? 'once' : `${count} times`}`);
</script>

<span class="crowns" style:--ink={subColor(subroomById('top-chicken'))} title={words}>
	<span class="mark" aria-hidden="true"><Crown {size} />{count}</span>
	<span class="sr-only">{words}</span>
</span>

<style>
	/* In Top Chicken's own ink, deepened until small type reads in it. */
	.crowns {
		display: inline-flex;
		align-items: center;
		font-weight: 700;
		color: color-mix(in srgb, var(--ink) var(--name-mix), var(--text-primary));
		white-space: nowrap;
	}

	.mark {
		display: inline-flex;
		gap: 3px;
		align-items: center;
	}
</style>
