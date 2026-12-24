<!--
  Ported from aturi.to (atpota-to/aturi, `testing` at ef585dd,
  src/components/explore/network/NetworkBlocksSide.tsx), and since changed
  to count communities only. Copyright (C) dame.
  MIT here (see LICENSE); GPL-3.0-or-later in aturi.

  Beside the map while it shows blocks: how the communities block each
  other, as a whole until one is picked (from the key, a list or the map),
  then that community's blocks on each other one and theirs on it. There is
  no account's pane: the file counts blocks by community, and so does this.

  A community picked on a coarser level than the map shows (A, with the map
  split into A1, A2…) keeps its own level's figures.
-->
<script lang="ts">
	import { blockLevelFor } from '#lib/map/networkBlocks.ts';
	import BlocksGroup from '#lib/map/side/BlocksGroup.svelte';
	import BlocksOverview from '#lib/map/side/BlocksOverview.svelte';
	import type { BlocksSideProps } from '#lib/map/side/shared.ts';

	let props: BlocksSideProps = $props();

	const here = $derived(blockLevelFor(props.blocks, props.levels, props.level));
	const picked = $derived(
		props.spot?.kind === 'cluster' && props.spot.level <= props.level ? props.spot : null
	);
	const pickedFigures = $derived(
		picked ? blockLevelFor(props.blocks, props.levels, picked.level) : null
	);
</script>

{#if !here}
	<aside class="nx-pane" aria-live="polite">
		<p class="nx-text">
			Blocks can’t be shown just now. They were counted for communities the map has since redrawn.
		</p>
	</aside>
{:else if picked && pickedFigures}
	<BlocksGroup {...props} figures={pickedFigures} at={picked.level} cluster={picked.cluster} />
{:else}
	<BlocksOverview {...props} figures={here} />
{/if}
