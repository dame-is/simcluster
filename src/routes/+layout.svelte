<script lang="ts">
	import '../app.css';
	import { onMount, untrack } from 'svelte';
	import { goto, onNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import { countVisits } from '#lib/analytics.ts';
	import favicon from '#lib/assets/favicon.svg';
	import { access, building, gate } from '#lib/atproto/access.svelte.ts';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { faceFor, wantFaces } from '#lib/atproto/faces.svelte.ts';
	import { group } from '#lib/atproto/group.svelte.ts';
	import { known } from '#lib/atproto/known.svelte.ts';
	import { moderation } from '#lib/atproto/moderation.svelte.ts';
	import { haveNames } from '#lib/atproto/names.svelte.ts';
	import { hidden } from '#lib/blocks/hidden.svelte.ts';
	import { labelChoices } from '#lib/labels/choices.svelte.ts';
	import { declaration } from '#lib/clients/declaration.svelte.ts';
	import { clock } from '#lib/data/clock.svelte.ts';
	import LinkPicker from '#lib/clients/LinkPicker.svelte';
	import Peek from '#lib/directory/Peek.svelte';
	import { profiles } from '#lib/directory/profiles.svelte.ts';
	import MinimapCorner from '#lib/floor/MinimapCorner.svelte';
	import { homeScreen } from '#lib/install/install.svelte.ts';
	import InstallHint from '#lib/install/InstallHint.svelte';
	import KeyHost from '#lib/keys/KeyHost.svelte';
	import MiniPlayer from '#lib/listening/MiniPlayer.svelte';
	import { presence } from '#lib/data/presence.svelte.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { photos } from '#lib/photos/photos.svelte.ts';
	import { rainshare } from '#lib/rainshare/rainshare.svelte.ts';
	import { redthat } from '#lib/redthat/redthat.svelte.ts';
	import { looked } from '#lib/news/looked.svelte.ts';
	import { lookedUpTo } from '#lib/news/news.ts';
	import { notifications } from '#lib/notifications/notifications.svelte.ts';
	import { tabNotices } from '#lib/notifications/tell.svelte.ts';
	import { countInTitle } from '#lib/notifications/title.ts';
	import { sitePath } from '#lib/push/config.ts';
	import { here } from '#lib/push/here.svelte.ts';
	import { push } from '#lib/push/push.svelte.ts';
	import { isClosed, roomById, roomForPath, subroomForPath } from '#lib/rooms.ts';
	import { settings } from '#lib/settings/settings.svelte.ts';
	import { talk } from '#lib/talk/channels.svelte.ts';
	import { picker } from '#lib/talk/picker.svelte.ts';
	import { guide } from '#lib/tour/guide.svelte.ts';
	import { doneIn } from '#lib/tour/steps.ts';
	import TourNote from '#lib/tour/TourNote.svelte';
	import { tour } from '#lib/tour/tour.svelte.ts';
	import NewVersion from '#lib/update/NewVersion.svelte';
	import Arrival from '#lib/ui/Arrival.svelte';
	import { busy } from '#lib/ui/busy.svelte.ts';
	import { dismissOnly } from '#lib/ui/dismiss.ts';
	import Fetched from '#lib/ui/Fetched.svelte';
	import Header from '#lib/ui/Header.svelte';
	import { settleAfterKeys } from '#lib/ui/settle.ts';
	import { dismissSplash } from '#lib/ui/splash.ts';
	import { trail } from '#lib/ui/trail.svelte.ts';
	import { travel } from '#lib/ui/travel.ts';
	import { counter } from '#lib/usage/counter.ts';
	import { placeOf, whoIs } from '#lib/usage/usage.ts';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	// There is a page now, so the splash that stood in for one can go, and the visit can be counted.
	onMount(() => {
		void account.start();
		if (account.whose) store.expect();
		void group.loadFace();
		notifications.start();
		tabNotices.start();
		dismissSplash();
		homeScreen.start();
		void push.start();
		// A notification pressed while the site is open: the service worker asks this window to go there.
		const opened = (event: MessageEvent) => {
			const message = event.data as { type?: unknown; path?: unknown } | null;
			if (message?.type === 'simcluster:open' && sitePath(message.path)) void goto(message.path);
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

	// And before the page's name in the browser's tab.
	$effect(() => countInTitle(notifications.unread));

	onMount(countVisits);

	onMount(dismissOnly);

	onMount(settleAfterKeys);

	onNavigate(travel);

	trail.follow();

	// Wherever this tab goes, that is what presence says.
	$effect(() => {
		const room = roomForPath(page.url.pathname);
		presence.go(room && !isClosed(room) ? room.id : 'floor');
	});

	// And it is added to the day's totals of how much each room is used, with nobody's name on
	// it (src/lib/usage), once it is known whether this is a member.
	$effect(() => {
		const place = placeOf(page.url.pathname);
		const who = whoIs(access().kind);
		if (place && who) untrack(() => void counter.open(place, who));
	});

	// Whoever signs out, or whose sign-in has run out, even before it could be picked up:
	// forget what they are to the group and where they have been in this tab.
	let whose: string | null = null;
	$effect(() => {
		const now = account.whose;
		if (now === undefined) return;
		untrack(() => {
			if (whose && whose !== now) group.forget(whose);
			whose = now;
			trail.keepFor(now);
		});
	});

	// Whoever signs out, let go of this device's notifications. A sign-in that runs out leaves
	// them, for when they sign in again; someone else signing in lets them go (finishTying).
	$effect(() => {
		const left = account.left;
		if (left) untrack(() => void push.signedOut(left));
	});

	// Whoever signs in, ask the group what they are to it, and find what this browser
	// kept of everyone's names. Someone whose kept sign-in could not be picked up after
	// all shows as signed out, and is nobody to the group until it is.
	let signedIn: string | null = null;
	$effect(() => {
		const did = account.did;
		untrack(() => {
			if (signedIn && !did) group.forget(signedIn);
			signedIn = did;
			void known.open(did);
			if (did) {
				void group.loadStanding();
				void push.finishTying();
			}
		});
	});

	// A member's own name and face, for the header to open with on their next visit.
	$effect(() => {
		const did = group.isMember ? account.did : null;
		if (did && profiles.has(did)) known.learnFace(did, faceFor(did) ?? null);
	});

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

	// A member gets the rooms; for anyone else they stay shut. Whoever is hidden from the
	// member, by a block either way or a mute, shows as a stub where they wrote, and not
	// at all among who is around (src/lib/blocks).
	$effect(() => {
		const session = account.session;
		const member = group.isMember;
		untrack(
			() =>
				void store.connect(session, member, {
					mayShow: () => settings.mayShow(),
					// Whoever it mentions or answers, or who asked for everything in its room, can be told.
					written: (written) => void push.relayWrite(written, store.db),
					sight: (did) => hidden.sight(did),
					named: haveNames
				})
		);
	});

	// For a member who asked to be told of everything in a room: say that they are here.
	$effect(() => here.follow(group.isMember));

	// For a member, the blocks either way between them and everyone who has written in
	// the rooms are read, and whom they mute, if they want people they mute hidden
	// (src/lib/blocks). Whom they block themselves is asked while the group is still
	// saying whether they are a member, since the rooms can't open without it.
	$effect(() => {
		const asked = group.isMember || access().kind === 'checking';
		const session = asked ? account.session : null;
		const spaces = [store.shared, redthat.space, photos.space];
		const writers = spaces.flatMap((space) => (space ? [...space.writers, ...space.expected] : []));
		const mutes = group.isMember && settings.mutes === 'hide' && account.readingMutes !== 'no';
		untrack(() => hidden.keep(session, writers, mutes));
	});

	// What the person has chosen on Bluesky about pictures under a warning, unless their
	// sign-in doesn't let the site see it (src/lib/labels).
	$effect(() => {
		const session = account.session;
		const allowed = account.readingLabelPrefs !== 'no';
		untrack(() => labelChoices.keep(session, allowed));
	});

	// Each is opened in its room, and shut again on signing out, and for someone a room
	// no longer lets in while it is being built.
	$effect(() => {
		const session = account.session;
		const member = group.isMember;
		const redthatShut = building(roomById('redthat')!);
		const photosShut = building(roomById('photos')!);
		untrack(() => {
			rainshare.keep(session, member);
			redthat.keep(session, member && !redthatShut);
			photos.keep(session, member && !photosShut);
		});
	});

	// While what is showing is from the last visit, and what has changed since is still
	// being read, the mark waits: nothing else says so.
	const catchingUp = $derived(
		[store.shared, redthat.space, photos.space, rainshare.space].some((one) => one?.catchingUp)
	);
	$effect(() => {
		if (catchingUp) return busy.hold();
	});

	// The shared rooms look for news more often wherever a channel is on the screen and
	// at the whiteboard, which is a page of Create and not the whole of it.
	$effect(() => {
		const shared = store.shared;
		const place = presence.place;
		const talking = talk.viewing !== null;
		const drawing = subroomForPath(page.url.pathname)?.id === 'board';
		untrack(() => {
			shared?.go(place);
			shared?.quicken(talking || place === 'chat' || drawing);
		});
	});

	// What the member says they are up to goes with where they are. This comes before
	// whether they are shown, so the first time where they are is said, it is said with
	// it. A status whose time is up turns null with the clock.
	$effect(() => {
		const shared = store.shared;
		const status = settings.liveStatus;
		untrack(() => shared?.setStatus(status));
	});

	// Nothing is said of where the member is until it is known whether they let others see it.
	$effect(() => {
		const shared = store.shared;
		// A time hidden for running out shows them again: `hidden` turns false with the clock.
		const shown = settings.known ? !settings.hidden : null;
		untrack(() => {
			if (shown !== null) shared?.show(shown);
		});
	});

	// The tour (src/lib/tour/): a room whose page has opened has been gone into. This
	// comes before the room is marked looked at below, so a room gone into for the first
	// time is still news to the tour; one looked in before there was a tour is ticked off
	// without a word.
	$effect(() => {
		const room = roomForPath(page.url.pathname);
		const did = account.did;
		if (!room || isClosed(room) || !did) return;
		// A page of a room that is shut by itself, while it is built, is not the room gone into.
		const sub = subroomForPath(page.url.pathname) ?? undefined;
		if (access().kind !== 'member' || gate(room, sub).kind !== 'open') return;
		untrack(() => tour.visit(room.id, did, guide.seen.has(room.id)));
	});

	// What the rooms show the member has done is ticked off: without a word the first
	// time they have been read through, since that was done before.
	let doneFor: string | null = null;
	$effect(() => {
		const me = store.me?.id;
		const db = store.db;
		if (!me || !store.settled) return;
		untrack(() => {
			const quietly = doneFor !== me;
			doneFor = me;
			for (const task of doneIn(db, me)) tour.done(task, me, quietly);
		});
	});

	// So is setting a status, which is kept in the member's settings.
	let statusFor: string | null = null;
	$effect(() => {
		const did = account.did;
		const set = settings.status !== null;
		if (!did || settings.sync === 'reading' || access().kind !== 'member') return;
		untrack(() => {
			const quietly = statusFor !== did;
			statusFor = did;
			if (set) tour.done('status', did, quietly);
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
		const pool = photos.space;
		const albums = pool?.status === 'live' ? pool.albums : null;
		const db = store.db;
		void clock.now;
		untrack(() => looked.mark(room, lookedUpTo(room, db, Date.now(), { asks, albums })));
	});

	// And once more on leaving the room, or putting the tab away, when it is sent to the
	// person's settings too.
	$effect(() => {
		const room = roomForPath(page.url.pathname)?.id;
		if (!room || !store.shared || !looked.visible) return;
		return () =>
			untrack(() => {
				looked.mark(room, Date.now());
				looked.flush();
			});
	});

	// Back from signing in as the group to hide, pin or unpin something: it is done once
	// the rooms are open.
	$effect(() => {
		void account.groupSession;
		void store.shared?.status;
		for (const room of [redthat, photos, rainshare]) void room.space?.status;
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

	$effect(() => {
		const others = presence.people.filter((person) => !person.you).map((person) => person.did);
		untrack(() => wantFaces(others));
	});

	/** Whether anything drawn over the page for someone signed in has been asked for. */
	const askedOver = $derived(
		!!(moderation.reporting || picker.for || talk.openOver(page.url.pathname))
	);
	function putAwayOver() {
		moderation.reporting = null;
		picker.close();
		talk.hide();
	}
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

<Header />
<KeyHost />
<main id="main" tabindex="-1">
	{@render children()}
</main>
<Arrival />
<LinkPicker />
<Peek />
<MiniPlayer />
<MinimapCorner />
<InstallHint />
<TourNote />
<NewVersion />
<!-- What only someone signed in is shown over the pages, fetched once someone is. -->
{#if account.did}
	<Fetched
		load={() => import('#lib/ui/SignedIn.svelte')}
		wanted={askedOver}
		putAway={putAwayOver}
		ahead
		place={page.url.pathname}
	/>
{/if}

<style>
	/*
	 * What is left of the window under the strip the site's tools stand in.
	 * Each page leaves its own room for a phone's dock.
	 */
	main {
		min-height: calc(var(--window-h) - var(--bar-h));
		outline: none;
	}
</style>
