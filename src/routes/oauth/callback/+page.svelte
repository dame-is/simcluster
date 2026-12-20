<script lang="ts">
	import { resolve } from '$app/paths';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { SITE_NAME } from '#lib/site.ts';
	import Loader from '#lib/ui/Loader.svelte';

	/**
	 * Where a sign-in comes back to from the person's own server. The layout
	 * finishes it (src/lib/atproto/account.svelte.ts) and goes on to where
	 * they started; this page is what shows for the moment that takes: the
	 * mark, waiting.
	 */
</script>

<svelte:head>
	<title>Signing in · {SITE_NAME}</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="back">
	{#if account.error}
		<p role="alert">{account.error}</p>
		<a class="btn" href={resolve('/')}>Back to the floor</a>
	{:else}
		<Loader label="Signing you in…" size={96} />
	{/if}
</div>

<style>
	.back {
		display: grid;
		gap: 16px;
		place-content: center;
		justify-items: center;
		min-height: calc(100dvh - var(--chrome-h));
		margin-top: var(--inset-top);
		padding: var(--page-edge);
		text-align: center;
	}
</style>
