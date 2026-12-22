<script lang="ts">
	import '../app.css';
	import { onMount, untrack } from 'svelte';
	import { goto, onNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import { countVisits } from '#lib/analytics.ts';
	import favicon from '#lib/assets/favicon.svg';
	import { access, building, gate } from '#lib/atproto/access.svelte.ts';
	import { account } from '#lib/atproto/account.svelte.ts';
	import AwayNote from '#lib/away/AwayNote.svelte';
	import AwaySummary from '#lib/away/AwaySummary.svelte';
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
	import ModNote from '#lib/moderation/ModNote.svelte';
	import ReportDialog from '#lib/moderation/ReportDialog.svelte';
	import { presence } from '#lib/data/presence.svelte.ts';
	import { store } from '#lib/data/store.svelte.ts';
	import { photos } from '#lib/photos/photos.svelte.ts';
	import { rainshare } from '#lib/rainshare/rainshare.svelte.ts';
	import { redthat } from '#lib/redthat/redthat.svelte.ts';
	import { looked } from '#lib/news/looked.svelte.ts';
	import { lookedUpTo } from '#lib/news/news.ts';
	import { notifications } from '#lib/notifications/notifications.svelte.ts';
	import { push } from '#lib/push/push.svelte.ts';
	import { isClosed, roomById, roomForPath } from '#lib/rooms.ts';
	import { settings } from '#lib/settings/settings.svelte.ts';
	import ChannelPanel from '#lib/talk/ChannelPanel.svelte';
	import { talk } from '#lib/talk/channels.svelte.ts';
	import ReactionPicker from '#lib/talk/ReactionPicker.svelte';
	import Summons from '#lib/talk/Summons.svelte';
	import { guide } from '#lib/tour/guide.svelte.ts';
	import { doneIn, type ExtraId } from '#lib/tour/steps.ts';
	import TourNote from '#lib/tour/TourNote.svelte';
	import { tour } from '#lib/tour/tour.svelte.ts';
	import Arrival from '#lib/ui/Arrival.svelte';
	import { busy } from '#lib/ui/busy.svelte.ts';
	import { dismissOnly } from '#lib/ui/dismiss.ts';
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

	// Count this page and the ones after it, where the site was built on Vercel (src/lib/analytics.ts).
	onMount(countVisits);

	// A tap that puts away whatever is open over the page goes no further than that.
	onMount(dismissOnly);

	// Going from one page to another is shown as a move, where the browser can draw one.
	onNavigate(travel);

	// Where this tab has been, so that one press goes back to the last place (src/lib/ui/trail.svelte.ts).
	trail.follow();

	// Wherever this tab goes, say so: that is what presence is.
	$effect(() => {
		const room = roomForPath(page.url.pathname);
		presence.go(room && !isClosed(room) ? room.id : 'floor');
	});

	// Whoever signs in, ask the group what they are to it, and find what this browser kept of
	// everyone's names; whoever signs out, forget it, and let go of this device if it was tied
	// to them for notifications.
	let standingOf: string | null = null;
	$effect(() => {
		const did = account.did;
		untrack(() => {
			if (standingOf && standingOf !== did) {
				group.forget(standingOf);
				void push.signedOut(standingOf);
			}
			standingOf = did;
			void known.open(did);
			if (did) void group.loadStanding();
		});
	});

	// A member's own name and face, for the header to open with on their next visit.
	$effect(() => {
		const did = group.isMember ? account.did : null;
		if (did && profiles.has(did)) known.learnFace(did, faceFor(did) ?? null);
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
	// Whoever is hidden from the member, by a block either way or a mute, shows
	// as a stub where they wrote, and not at all among who is around (src/lib/blocks).
	$effect(() => {
		const session = account.session;
		const member = group.isMember;
		untrack(
			() =>
				void store.connect(session, member, {
					mayShow: () => settings.mayShow(),
					// Whoever a kept line, thread or reply mentions or answers can be sent a push.
					written: (written) => void push.relayWrite(written, store.db),
					sight: (did) => hidden.sight(did),
					named: haveNames
				})
		);
	});

	// For a member, the blocks either way between them and everyone who has
	// written in the rooms (and in the redth.at community and the Photos room's
	// pool, once each is open) are read, and whom they mute, if they want
	// people they mute hidden and have let the site see that (src/lib/blocks).
	// Whom they block themselves is asked of their own server while the group is
	// still saying whether they are a member, since the rooms can't open without it.
	$effect(() => {
		const asked = group.isMember || access().kind === 'checking';
		const session = asked ? account.session : null;
		const spaces = [store.shared, redthat.space, photos.space];
		const writers = spaces.flatMap((space) => (space ? [...space.writers, ...space.expected] : []));
		const mutes = group.isMember && settings.mutes === 'hide' && account.readingMutes !== 'no';
		untrack(() => hidden.keep(session, writers, mutes));
	});

	// What the person has chosen on Bluesky about adult content and other pictures under a
	// warning, once they let the site see it, so the same holds here (src/lib/labels).
	$effect(() => {
		const session = account.session;
		const allowed = account.readingLabelPrefs !== 'no';
		untrack(() => labelChoices.keep(session, allowed));
	});

	// The Rainshare board, the redth.at community and the photos, each opened in its room, are
	// shut again on signing out, and for someone a room no longer lets in while it is being built.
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

	// While what is showing is from the last visit, and what has changed since is still being
	// read, the mark waits: nothing else says so, since there is nothing to stand in for.
	const catchingUp = $derived(
		[store.shared, redthat.space, photos.space, rainshare.space].some((one) => one?.catchingUp)
	);
	$effect(() => {
		if (catchingUp) return busy.hold();
	});

	// The shared rooms hear where this tab is, and look for news more often wherever a channel
	// is on the screen (the chat room, or the chat over a room) and at the whiteboard.
	$effect(() => {
		const shared = store.shared;
		const place = presence.place;
		const talking = talk.viewing !== null;
		untrack(() => {
			shared?.go(place);
			shared?.quicken(talking || place === 'chat' || place === 'whiteboard');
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

	// The tour (src/lib/tour/): a room whose page has opened for a member has
	// been gone into. Before the room is marked looked at below, so a room gone
	// into for the first time is still news to the tour; one looked in before
	// there was a tour is ticked off without a word.
	$effect(() => {
		const room = roomForPath(page.url.pathname);
		const did = account.did;
		if (!room || isClosed(room) || !did) return;
		if (access().kind !== 'member' || gate(room).kind !== 'open') return;
		untrack(() => tour.visit(room.id, did, guide.seen.has(room.id)));
	});

	// And what the rooms show the member has done is ticked off: without a word
	// the first time they have been read through, since that was done before.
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

	// What is optional on the tour is about this device, which says itself how it stands
	// (guide.extras). One seen undone in this tab and then done is news; one done before is not.
	const undone = new Set<ExtraId>();
	$effect(() => {
		if (!guide.on) return;
		const extras = guide.extras;
		untrack(() => {
			for (const { extra, done } of extras) {
				if (!done) undone.add(extra.id);
				else if (undone.delete(extra.id)) tour.doneHere(extra.id);
			}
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

	// Back from signing in as the group to hide, pin or unpin something in the rooms (or hide
	// something in the redth.at community): it is done once they are open.
	$effect(() => {
		void account.groupSession;
		void store.shared?.status;
		void redthat.space?.status;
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
{#if account.did}
	<ReportDialog />
	<ModNote />
	<ReactionPicker />
	<ChannelPanel />
	<Summons />
	<AwayNote />
	<AwaySummary />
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
