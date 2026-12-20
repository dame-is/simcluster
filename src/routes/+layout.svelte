<script lang="ts">
	import '../app.css';
	import { page } from '$app/state';
	import favicon from '#lib/assets/favicon.svg';
	import { presence } from '#lib/data/presence.svelte.ts';
	import { roomForPath } from '#lib/rooms.ts';
	import Header from '#lib/ui/Header.svelte';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	// Wherever this tab goes, say so: that is what presence is.
	$effect(() => {
		presence.go(roomForPath(page.url.pathname)?.id ?? 'floor');
	});
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

<Header />
<main>
	{@render children()}
</main>

<style>
	main {
		min-height: calc(100dvh - var(--header-h));
	}
</style>
