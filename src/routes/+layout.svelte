<script lang="ts">
	import '../app.css';
	import { onMount, untrack } from 'svelte';
	import { goto, onNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import favicon from '#lib/assets/favicon.svg';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { wantFaces } from '#lib/atproto/faces.svelte.ts';
	import { group } from '#lib/atproto/group.svelte.ts';
	import { moderation } from '#lib/atproto/moderation.svelte.ts';
	import { declaration } from '#lib/clients/declaration.svelte.ts';
	import { clock } from '#lib/data/clock.svelte.ts';
	import LinkPicker from '#lib/clients/LinkPicker.svelte';
	import Peek from '#lib/directory/Peek.svelte';
	import MinimapCorner from '#lib/floor/MinimapCorner.svelte';
	import { homeScreen } from '#lib/install/install.svelte.ts';
	import InstallHint from '#lib/install/InstallHint.svelte';
	import MiniPlayer from '#lib/listening/MiniPlayer.svelte';
	import ModNote from '#lib/moderation/ModNote.svelte';
	import ReportDialog from '#lib/moderation/ReportDialog.svelte';
	import { presence } from '#lib/data/presence.svelte.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { rainshare } from '#lib/rainshare/rainshare.svelte.ts';
	import { looked } from '#lib/news/looked.svelte.ts';
	import { lookedUpTo } from '#lib/news/news.ts';
	import { notifications } from '#lib/notifications/notifications.svelte.ts';
	import { push } from '#lib/push/push.svelte.ts';
	import { roomForPath } from '#lib/rooms.ts';
	import { settings } from '#lib/settings/settings.svelte.ts';
	import ReactionPicker from '#lib/talk/ReactionPicker.svelte';
	import Summons from '#lib/talk/Summons.svelte';
	import Arrival from '#lib/ui/Arrival.svelte';
	import Header from '#lib/ui/Header.svelte';
	import { dismissSplash } from '#lib/ui/splash.ts';
	import { trail } from '#lib/ui/trail.svelte.ts';
	import { travel } from '#lib/ui/travel.ts';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	// Pick up a sign-in this browser has (or finish one), and read the group's public face.
	// There is a page now, so the splash that stood in for one can go, and the visit can be counted.
	onMount(() => {
		void account.start();
		void group.loadFace();
		notifications.start();
		dismissSplash();
		homeScreen.start();
		void push.start();
		// A notification pressed while the site is open: the service worker asks this window to go there.
		const opened = (event: MessageEvent) => {
			const message = event.data as { type?: unknown; path?: unknown } | null;
			if (
				message?.type === 'simcluster:open' &&
				typeof message.path === 'string' &&
				message.path.startsWith('/')
			) {
				void goto(message.path);
			}
		};
		navigator.serviceWorker?.addEventListener('message', opened);
		return () => navigator.serviceWorker?.removeEventListener('message', opened);
	});

	// The bell's count on the app's icon, where the system shows one (an installed app).
	$effect(() => {
		const count = notifications.unread;
		untrack(() => {
			const nav = navigator as Navigator & {
				setAppBadge?: (n?: number) => Promise<void>;
				clearAppBadge?: () => Promise<void>;
			};
			if (!nav.setAppBadge || !nav.clearAppBadge) return;
			void (count > 0 ? nav.setAppBadge(count) : nav.clearAppBadge()).catch(() => {});
		});
	});

	// Going from one page to another is shown as a move, where the browser can draw one.
	onNavigate(travel);

	// Where this tab has been, so that one press goes back to the last place (src/lib/ui/trail.svelte.ts).
	trail.follow();

	// Wherever this tab goes, say so: that is what presence is.
	$effect(() => {
		presence.go(roomForPath(page.url.pathname)?.id ?? 'floor');
	});

	// Whoever signs in, ask the group what they are to it; whoever signs out, forget it,
	// and let go of this device if it was tied to them for notifications.
	let standingOf: string | null = null;
	$effect(() => {
		const did = account.did;
		untrack(() => {
			if (standingOf && standingOf !== did) {
				group.forget(standingOf);
				void push.signedOut(standingOf);
			}
			standingOf = did;
			if (did) void group.loadStanding();
		});
	});

	// A member reads the member list once, for the names in the rooms.
	$effect(() => {
		if (group.isMember && group.members === null) untrack(() => void group.loadMembers());
	});

	// Whoever is signed in keeps their settings in their own account; signed out, in this browser.
	// Their public Aturi declaration says where their Bluesky links open, unless they picked here.
	$effect(() => {
		const session = account.session;
		untrack(() => {
			void settings.connect(session);
			void declaration.connect(session);
		});
	});

	// A member gets the rooms; for anyone else they stay shut. Before each time
	// the rooms say where this tab is, they check that the member still lets them.
	$effect(() => {
		const session = account.session;
		const member = group.isMember;
		untrack(
			() =>
				void store.connect(session, member, {
					mayShow: () => settings.mayShow(),
					// Whoever a kept line, thread or reply mentions or answers can be sent a push.
					written: (written) => void push.relayWrite(written, store.db)
				})
		);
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

	// And what the member says they are up to, which goes with where they are. Before whether
	// they are shown, so the first time where they are is said, it is said with it. A status
	// whose time is up turns null with the clock, and the rooms say so.
	$effect(() => {
		const shared = store.shared;
		const status = settings.liveStatus;
		untrack(() => shared?.setStatus(status));
	});

	// And whether the member lets others see where they are: nothing is said until that is known.
	$effect(() => {
		const shared = store.shared;
		// A time hidden for running out shows them again: `hidden` turns false with the clock.
		const shown = settings.known ? !settings.hidden : null;
		untrack(() => {
			if (shown !== null) shared?.show(shown);
		});
	});

	// The room this tab is in is being looked at while the tab is: what is in it
	// now, and whatever comes into it while it is open, is no longer new. It is
	// marked again as the clock ticks (src/lib/news/looked.svelte.ts, which the
	// settings keep for whoever is signed in).
	$effect(() => {
		const room = roomForPath(page.url.pathname)?.id;
		if (!room || !store.shared || !looked.visible) return;
		const board = rainshare.space;
		const asks = board?.status === 'live' ? board.asks : null;
		const db = store.db;
		void clock.now;
		untrack(() => looked.mark(room, lookedUpTo(room, db, Date.now(), asks)));
	});

	// And once more on leaving the room, or putting the tab away, when the
	// person's other devices are sent what has been looked at.
	$effect(() => {
		const room = roomForPath(page.url.pathname)?.id;
		if (!room || !store.shared || !looked.visible) return;
		return () =>
			untrack(() => {
				looked.mark(room, Date.now());
				looked.flush();
			});
	});

	// Back from signing in as the group to hide, pin or unpin something in the rooms: it is done once they are open.
	$effect(() => {
		void account.groupSession;
		void store.shared?.status;
		untrack(() => moderation.finishAsGroup());
	});

	// Whoever signs out, or stops acting as the group, leaves nothing of the group's queue behind.
	$effect(() => {
		const asGroup = account.groupSession;
		const person = account.session;
		untrack(() => {
			if (!asGroup) moderation.forget();
			if (!person) moderation.reporting = null;
		});
	});

	// The faces of whoever is around, for their discs and cards.
	$effect(() => {
		const others = presence.people.filter((person) => !person.you).map((person) => person.did);
		untrack(() => wantFaces(others));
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
<LinkPicker />
<Peek />
<MiniPlayer />
<MinimapCorner />
<InstallHint />
{#if account.did}
	<ReportDialog />
	<ModNote />
	<ReactionPicker />
	<Summons />
{/if}

<style>
	/*
	 * What is left of the window under the strip the site's tools stand in.
	 * Home's canvas and the rooms' paper pull themselves up under that strip,
	 * and each page leaves its own room for a phone's dock.
	 */
	main {
		min-height: calc(100dvh - var(--bar-h));
		outline: none;
	}
</style>
