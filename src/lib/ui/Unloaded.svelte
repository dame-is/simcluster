<script lang="ts">
	import { updated } from '$app/state';
	import { foot } from '#lib/update/foot.svelte.ts';
	import FootLine from './FootLine.svelte';

	/**
	 * The line at the foot of the window when something was asked for whose
	 * code is fetched only then, and it couldn't be: the connection dropped, or
	 * the site has changed since the page was opened and the old files are
	 * gone. Only loading the page again mends the second, and that is left to
	 * the person, who may have something half written. ./Fetched.svelte draws
	 * it, and `onclose` takes it away.
	 *
	 * Which of the two it was is known a moment later, once the site has been
	 * asked (src/lib/update/NewVersion.svelte), and the line then says so.
	 */
	let { onclose }: { onclose: () => void } = $props();

	$effect(() => foot.take());
</script>

<FootLine role="alert" action="Load the page again" onaction={() => location.reload()} {onclose}>
	{#if updated.current}
		<p>The site has changed since you opened it, and this part needs the new version.</p>
	{:else}
		<p>Part of the site couldn’t be loaded.</p>
	{/if}
</FootLine>
