<script lang="ts">
	import Floor from '#lib/floor/Floor.svelte';
	import { SITE_LINE, SITE_NAME } from '#lib/site.ts';
</script>

<svelte:head>
	<title>{SITE_NAME}</title>
	<meta name="description" content={SITE_LINE} />
</svelte:head>

<h1 class="sr-only">{SITE_NAME}</h1>
<Floor />
