<!--
  An account's Top Chicken crowns, as facts in a side panel's list. Nothing
  for anyone never crowned, or before the crowns are read (once a visit,
  the same file and top-up the Top Chicken room reads).
-->
<script lang="ts">
	import { crownsOf, reigns } from '#lib/landmarks/crowns.svelte.ts';
	import { shortDate } from '#lib/landmarks/format.ts';
	import Fact from '#lib/map/side/Fact.svelte';

	let { did }: { did: string } = $props();

	const chicken = $derived(crownsOf(did));
	const reigning = $derived(reigns(did));
	const once = $derived(chicken?.crowns.length === 1);
	const times = $derived(
		`${once ? 'Once' : `${chicken?.crowns.length} times`}${reigning ? ', reigning now' : ''}`
	);
</script>

{#if chicken}
	<Fact k="Top Chicken" v={times} />
	<Fact k={once ? 'Crowned' : 'Last crowned'} v={shortDate(chicken.last.at)} />
{/if}
