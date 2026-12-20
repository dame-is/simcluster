<script lang="ts">
	import '../app.css';
	import { onMount, untrack } from 'svelte';
	import { onNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import favicon from '#lib/assets/favicon.svg';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { group } from '#lib/atproto/group.svelte.ts';
	import { presence } from '#lib/data/presence.svelte.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { rainshare } from '#lib/rainshare/rainshare.svelte.ts';
	import { roomForPath } from '#lib/rooms.ts';
	import Arrival from '#lib/ui/Arrival.svelte';
	import Header from '#lib/ui/Header.svelte';
	import { dismissSplash } from '#lib/ui/splash.ts';
	import { travel } from '#lib/ui/travel.ts';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	// Pick up a sign-in this browser has (or finish one), and read the group's public face.
	// There is a page now, so the splash that stood in for one can go.
	onMount(() => {
		void account.start();
		void group.loadFace();
		dismissSplash();
	});

	// Going from one page to another is shown as a move, where the browser can draw one.
	onNavigate(travel);

	// Wherever this tab goes, say so: that is what presence is.
	$effect(() => {
		presence.go(roomForPath(page.url.pathname)?.id ?? 'floor');
	});

	// Whoever signs in, ask the group what they are to it; whoever signs out, forget it.
	let standingOf: string | null = null;
	$effect(() => {
		const did = account.did;
		untrack(() => {
			if (standingOf && standingOf !== did) group.forget(standingOf);
			standingOf = did;
			if (did) void group.loadStanding();
		});
	});

	// A member reads the member list once, for the names in the rooms.
	$effect(() => {
		if (group.isMember && group.members === null) untrack(() => void group.loadMembers());
	});

	// A member gets the rooms; for anyone else they stay shut.
	$effect(() => {
		const session = account.session;
		const member = group.isMember;
		untrack(() => void store.connect(session, member));
	});

	// The Rainshare board, opened in its room, is shut again on signing out.
	$effect(() => {
		const session = account.session;
		const member = group.isMember;
		untrack(() => rainshare.keep(session, member));
	});

	// The shared rooms hear where this tab is, and look for news more often in the chat and at the whiteboard.
	$effect(() => {
		const shared = store.shared;
		const place = presence.place;
		untrack(() => {
			shared?.go(place);
			shared?.quicken(place === 'chat' || place === 'whiteboard');
		});
	});
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

<Header />
<main id="main" tabindex="-1">
	{@render children()}
</main>
<Arrival />

<style>
	/* Each page leaves its own room for the dock: the floor and the rooms' paper run on under it. */
	main {
		min-height: calc(100dvh - var(--bar-h));
		outline: none;
	}
</style>
