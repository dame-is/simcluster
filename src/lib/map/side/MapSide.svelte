<!--
  Ported from aturi.to (atpota-to/aturi, `testing` at ef585dd,
  src/components/explore/network/NetworkSide.tsx). Copyright (C) dame.
  MIT here (see LICENSE); GPL-3.0-or-later in aturi.

  Beside the map: the graph as a whole until an account is picked, then
  that account and its links, then, with a second account picked, what
  joins the two. A drawing says where things sit; this says what they are,
  in words and counts, and is how the map is read without a pointer: every
  community, kind and account in it is a button here.
-->
<script lang="ts">
	import SideAccount from '#lib/map/side/SideAccount.svelte';
	import SideOverview from '#lib/map/side/SideOverview.svelte';
	import SidePair from '#lib/map/side/SidePair.svelte';
	import type { SideProps } from '#lib/map/side/shared.ts';

	let props: SideProps = $props();
</script>

{#if props.selected >= 0 && props.other >= 0}
	<SidePair {...props} />
{:else if props.selected >= 0}
	<SideAccount {...props} />
{:else}
	<SideOverview {...props} />
{/if}
