<!--
  Beside the map while it shows an interaction layer: what MapSide is for
  links and MapBlocksSide for blocks, for who replied to, quoted, reposted
  or liked whom. The whole layer until an account is picked, then the
  account's own ties each way, then what passed between a pair.

  `view` is the links' view throughout, so "in common" and "mutuals" keep
  meaning what they mean on the other layers; the ties come in beside it.
-->
<script lang="ts">
	import TiesAccount from '#lib/map/side/TiesAccount.svelte';
	import TiesOverview from '#lib/map/side/TiesOverview.svelte';
	import TiesPair from '#lib/map/side/TiesPair.svelte';
	import type { TiesSideProps } from '#lib/map/side/shared.ts';

	let props: TiesSideProps = $props();
</script>

{#if props.selected >= 0 && props.other >= 0}
	<TiesPair {...props} />
{:else if props.selected >= 0}
	<TiesAccount {...props} />
{:else}
	<TiesOverview {...props} />
{/if}
