<!--
  Ported from aturi.to (atpota-to/aturi, `testing` at ef585dd, NetworkSide.tsx).
  Copyright (C) dame. MIT here (see LICENSE); GPL-3.0-or-later in aturi.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		title,
		meta,
		tools,
		children
	}: {
		title: string;
		/** A few words beside the title. */
		meta?: string;
		/** Or something to use there instead: a menu, a mark. */
		tools?: Snippet;
		children: Snippet;
	} = $props();
</script>

<section class="nx-section">
	<header>
		<h3>{title}</h3>
		{#if tools}
			{@render tools()}
		{:else if meta != null}
			<span class="mono">{meta}</span>
		{/if}
	</header>
	{@render children()}
</section>
