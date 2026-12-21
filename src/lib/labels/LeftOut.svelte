<script lang="ts">
	import { resolve } from '$app/paths';
	import { count } from '#lib/data/text.ts';

	/**
	 * A line under a list saying how many things in it the person has chosen
	 * not to see, by what they set on Bluesky about content warnings
	 * (labels.ts), so a list that is short says why. It leads to Settings,
	 * which says what they chose.
	 */
	let { n, what }: { n: number; what: string } = $props();
</script>

{#if n}
	<p class="small muted left">
		{count(n, what)} left out, by
		<a href={resolve('/settings#warnings-title')}>your choices about content warnings</a>.
	</p>
{/if}

<style>
	.left {
		margin: 14px 0 0;
	}
</style>
