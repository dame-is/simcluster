<!--
  Ported from aturi.to (atpota-to/aturi, `testing` at ef585dd, NetworkSide.tsx).
  Copyright (C) dame. MIT here (see LICENSE); GPL-3.0-or-later in aturi.
-->
<script lang="ts">
	let {
		handle,
		sub,
		onclick,
		onPreview
	}: {
		handle: string;
		sub: string;
		onclick: () => void;
		onPreview: (on: boolean) => void;
	} = $props();
</script>

<button
	type="button"
	class="nx-person"
	{onclick}
	onmouseenter={() => onPreview(true)}
	onmouseleave={() => onPreview(false)}
	onfocus={() => onPreview(true)}
	onblur={() => onPreview(false)}
>
	<span class="nx-person-face" aria-hidden="true">{handle.slice(0, 1).toUpperCase()}</span>
	<span class="nx-person-names">
		<span class="nx-person-name">{handle}</span>
		<span class="nx-person-sub">{sub}</span>
	</span>
</button>
