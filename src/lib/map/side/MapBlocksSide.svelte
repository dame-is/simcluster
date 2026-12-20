<!--
  Ported from aturi.to (atpota-to/aturi, `testing` at ef585dd,
  src/components/explore/network/NetworkBlocksSide.tsx). Copyright (C) dame.
  MIT here (see LICENSE); GPL-3.0-or-later in aturi.

  Beside the map while it shows blocks: what MapSide is for links, for who
  blocks whom. The whole of it until an account is picked (who is blocked
  most, who blocks most, which communities block which, when), then the
  account's own blocks each way, then for a pair, which of the two blocks
  the other and the accounts that still link them.

  `view` is the links' view throughout, so "in common" and "mutuals" keep
  meaning what they mean on the other layer; the blocks come in beside it.
-->
<script lang="ts">
	import BlocksAccount from '#lib/map/side/BlocksAccount.svelte';
	import BlocksOverview from '#lib/map/side/BlocksOverview.svelte';
	import BlocksPair from '#lib/map/side/BlocksPair.svelte';
	import type { BlocksSideProps } from '#lib/map/side/shared.ts';

	let props: BlocksSideProps = $props();
</script>

{#if props.selected >= 0 && props.other >= 0}
	<BlocksPair {...props} />
{:else if props.selected >= 0}
	<BlocksAccount {...props} />
{:else}
	<BlocksOverview {...props} />
{/if}
