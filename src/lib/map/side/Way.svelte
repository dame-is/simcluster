<!--
  Ported from aturi.to (atpota-to/aturi, `testing` at ef585dd, NetworkBlocksSide.tsx).
  Copyright (C) dame. MIT here (see LICENSE); GPL-3.0-or-later in aturi.

  A line as the map draws it for one way a block runs, beside the list it stands for.
-->
<script lang="ts">
	import type { BlockWay } from '#lib/map/networkGraph.ts';

	let { way }: { way: BlockWay } = $props();
</script>

<svg class="nx-way" data-block={way} width="22" height="8" aria-hidden="true">
	<line x1="1" y1="4" x2="21" y2="4" />
</svg>
