<!--
  Ported from aturi.to (atpota-to/aturi, `testing` at ef585dd, NetworkSide.tsx).
  Copyright (C) dame. MIT here (see LICENSE); GPL-3.0-or-later in aturi.
-->
<script lang="ts">
	import CrownCount from '#lib/landmarks/CrownCount.svelte';
	import { crownsOf } from '#lib/landmarks/crowns.svelte.ts';
	import { profiles, thumb } from '#lib/map/profiles.svelte.ts';

	let { did, handle }: { did: string; handle: string } = $props();

	const profile = $derived(profiles.get(did));
	const name = $derived(profile?.displayName?.trim() || handle);
	const chicken = $derived(crownsOf(did));
</script>

<div class="nx-who">
	{#if profile?.avatar}
		<img class="nx-avatar" src={thumb(profile.avatar)} alt="" loading="lazy" />
	{:else}
		<span class="nx-avatar" aria-hidden="true">
			{name.replace(/^@/, '').slice(0, 1).toUpperCase()}
		</span>
	{/if}
	<div class="nx-who-names">
		<span class="nx-who-dn">
			{name}
			{#if chicken}<CrownCount count={chicken.crowns.length} />{/if}
		</span>
		<span class="mono nx-who-hd">@{handle}</span>
	</div>
</div>
