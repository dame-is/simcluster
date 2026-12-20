<script lang="ts">
	import { SITE_NAME } from '#lib/site.ts';
</script>

<svelte:head><title>About · {SITE_NAME}</title></svelte:head>

<article class="about">
	<h1 class="display">What is the simcluster?</h1>
	<p>
		This page is being written. It will say what the simcluster is and where the name came from.
	</p>
</article>

<style>
	.about {
		max-width: calc(var(--cell) * 18);
		margin: 0 auto;
		padding: var(--cell) var(--page-edge);
	}

	h1 {
		margin-bottom: 16px;
		font-size: clamp(1.8rem, 5vw, 2.6rem);
	}
</style>
