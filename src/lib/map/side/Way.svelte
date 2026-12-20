<!--
  Ported from aturi.to (atpota-to/aturi, `testing` at ef585dd, NetworkBlocksSide.tsx).
  Copyright (C) dame. MIT here (see LICENSE); GPL-3.0-or-later in aturi.

  A line as the map draws it for one way blocks run between communities
  (solid for the ones a community makes, dashed for the ones made on it),
  beside the list it stands for; with `tie`, the same for a tie on an
  interaction layer.
-->
<script lang="ts">
	import type { TieWay } from '#lib/map/networkInteractions.ts';

	let { way, tie = false }: { way: TieWay; tie?: boolean } = $props();
</script>

<svg
	class="nx-way"
	data-block={tie ? undefined : way}
	data-tie={tie ? way : undefined}
	width="22"
	height="8"
	aria-hidden="true"
>
	<line x1="1" y1="4" x2="21" y2="4" />
</svg>
