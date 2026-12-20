<script lang="ts">
	import type { Snippet } from 'svelte';
	import { dock } from './dock.svelte.ts';
	import { display } from './screen.svelte.ts';

	/**
	 * A page's tools. In a wide window they stay here, where the page wrote
	 * them. On a phone they are drawn in the strip on the dock instead, for
	 * as long as this is on the page.
	 */
	let {
		label,
		children
	}: {
		/** What the strip is called, for someone who can't see it: "Map tools". */
		label: string;
		children: Snippet;
	} = $props();

	$effect(() => {
		if (!display.phone) return;
		const mine = children;
		dock.tools = mine;
		dock.label = label;
		return () => {
			if (dock.tools === mine) dock.tools = null;
		};
	});
</script>

{#if !display.phone}{@render children()}{/if}
