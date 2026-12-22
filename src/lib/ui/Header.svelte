<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { scrollY } from 'svelte/reactivity/window';
	import { afterNavigate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { navigating, page } from '$app/state';
	import { access, building, locked } from '#lib/atproto/access.svelte.ts';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { composer } from '#lib/bluesky/composer.svelte.ts';
	import { group } from '#lib/atproto/group.svelte.ts';
	import { moderation } from '#lib/atproto/moderation.svelte.ts';
	import { client } from '#lib/clients/client.svelte.ts';
	import Faces from '#lib/floor/Faces.svelte';
	import ActiveNow from '#lib/floor/ActiveNow.svelte';
	import Minimap from '#lib/floor/Minimap.svelte';
	import { presence } from '#lib/data/presence.svelte.ts';
	import NoteFilter from '#lib/notifications/NoteFilter.svelte';
	import NoteList from '#lib/notifications/NoteList.svelte';
	import { goingTo } from '#lib/keys/actions.ts';
	import Kbd from '#lib/keys/Kbd.svelte';
	import { keys } from '#lib/keys/keys.svelte.ts';
	import { notifications } from '#lib/notifications/notifications.svelte.ts';
	import { reportHref } from '#lib/forge/link.ts';
	import { ABOUT, HOME_NAME, PAGES, SETTINGS } from '#lib/place.ts';
	import { ROOMS, subColor, subroomsOf } from '#lib/rooms.ts';
	import PresenceChoice from '#lib/settings/PresenceChoice.svelte';
	import { PALETTES, theme, THEMES } from '#lib/theme.svelte.ts';
	import { guide } from '#lib/tour/guide.svelte.ts';
	import TourBar from '#lib/tour/TourBar.svelte';
	import TourCard from '#lib/tour/TourCard.svelte';
	import { tour } from '#lib/tour/tour.svelte.ts';
	import Appearance from './Appearance.svelte';
	import { busy } from './busy.svelte.ts';
	import Disc from './Disc.svelte';
	import { dock } from './dock.svelte.ts';
	import { dockFold } from './dockfold.svelte.ts';
	import { fades } from './fades.ts';
	import { here } from './here.svelte.ts';
	import HomeIcon from './HomeIcon.svelte';
	import Lock from './Lock.svelte';
	import Logo from './Logo.svelte';
	import { fold } from './motion.ts';
	import { overview } from './overview.svelte.ts';
	import Roll from './Roll.svelte';
	import Wip from './Wip.svelte';
	import { display } from './screen.svelte.ts';
	import SheetClose from './SheetClose.svelte';
	import SignIn from './SignIn.svelte';
	import Unloaded from './Unloaded.svelte';
	import { lookOf } from './trail.ts';
	import { trail } from './trail.svelte.ts';
	import { depthOf } from './travel.ts';

	/**
	 * The site's tools, and the one place its way-finding lives. In a wide
	 * window they float in the top two corners of the page, with nothing
	 * between them: the page runs on under them, and so does Home's canvas.
	 * On a phone they are a dock along the bottom, where a thumb reaches.
	 *
	 * The corner on the left is for getting about. Up goes one level up from
	 * here: out of a post to redth.at, out of a room to Home. (A room's
	 * name at the head of its page goes up as well, and stays at the top as
	 * the page scrolls: RoomShell.svelte. On a phone that is where it can
	 * say so.) Beside it is
	 * where you are, which opens the list of everywhere there is to go. Home
	 * is the picture of that list, so the rooms are not also spelled out
	 * along the top. Off Home the site's mark stands beside them, and opens
	 * the overview (Overview.svelte): everything at a glance, and a box to
	 * type into. On Home the mark is in the middle of the rooms and does the
	 * same. Ctrl or ⌘ with K opens it from anywhere, and the site's other
	 * keyboard shortcuts are in src/lib/keys/. In a wide window with a
	 * pointer, the keys for a place are named beside it in the list, and
	 * the keys for a tool in its title.
	 *
	 * Beside them, once this tab has been somewhere else, is the way back:
	 * the last place before this one, at whatever was open there, as far
	 * down as it was left (trail.svelte.ts). Pressed, it goes there, and the
	 * button turns to name the place it came from, so pressing it again
	 * comes back. Ctrl or ⌘ with J does the same from anywhere. It never
	 * offers Home, or the room a room inside a room is in, since the way up
	 * goes there already. On a phone the dock has no room for it, so it is
	 * pinned to the foot of the list of places instead, nearest the thumb.
	 *
	 * The corner on the right is for you: what the simcluster is (the ⓘ, to
	 * the About page), writing a post, your notifications, how the site looks,
	 * and who you are signed in as. The bell is there for anyone signed in,
	 * and for a visitor while there is an announcement. On a phone the ⓘ is
	 * in the dock on Home only: in a room the dock also holds the site's mark
	 * and the way up, and the room's name needs the room more. There, About
	 * is second in the list of places, just under Home. Settings comes after
	 * it there, ahead of the rooms, at any width: at the end of the list it
	 * was out of sight until the list was scrolled. On a phone the mark
	 * is the first of these buttons, not beside the way up: the way up and
	 * where you are have the left end of the dock to themselves, and every
	 * button is on the right.
	 *
	 * On a phone the dock also carries the page's own tools, in a strip above
	 * the way-finding (dock.svelte.ts), so that they are in reach as well.
	 *
	 * A phone's dock can be folded into the site's mark instead, where that
	 * is chosen (dockfold.svelte.ts, under Appearance in Settings and in the
	 * overview): a thumb that is typing, scrolling or swiping the browser
	 * away lands on the foot of the screen too. Folded, the dock is the mark
	 * alone in the bottom corner chosen for it, left or right, waiting while
	 * anything is waited for as the mark always does, with how many
	 * notifications are new on its corner. What stands over the foot of the
	 * page comes down onto its row then (src/app.css, --dock-drop).
	 * Pressed, the dock comes out of it whole, the page's tools and all, over
	 * the page and without moving it. It goes back into the mark on the way
	 * to another page, at a press anywhere but on it, once the page has been
	 * scrolled a little, and at Escape; not while a sheet it opened is up.
	 *
	 * While a member has the tour out (src/lib/tour/), it has a button beside
	 * the way-finding in a wide window: a bar of the rooms, filling in as they
	 * are gone into, which opens the tour's card. A phone has no room for it
	 * in the dock, so there the card heads the list of places, the rooms in
	 * the list are ticked off as they are gone into, and where you are wears
	 * a dot until the tour has been seen once. It opens of itself once the
	 * welcome is over, and, in a wide window, the first time a member who
	 * joined before there was a tour comes to Home.
	 *
	 * A phone has no corner to spare for the minimap (src/lib/floor/), so for
	 * a member the list of places starts with it there: the rooms drawn
	 * small with everyone in them, and everyone else as discs under it. A
	 * room or a disc goes straight there, as anything else in the list does.
	 * Under them, how many in the cluster are active on Bluesky now, and the
	 * way to the Map (src/lib/floor/ActiveNow.svelte).
	 *
	 * Your own disc opens who you are, and first in it is your profile: your
	 * page in the Directory, or, when you are not in the list it reads, your
	 * profile in the app you read Bluesky with.
	 *
	 * The tools are the one thing that is on every page, so when the page
	 * changes they change in place: the mark and the way up open beside the
	 * name or close again, the swatch takes the room's ink, and the names roll
	 * over to the new ones (upward on the way in, downward on the way back
	 * out).
	 */

	const place = $derived(here());
	const now = $derived(access());
	const people = $derived(presence.people);
	const others = $derived(people.filter((p) => !p.you));
	/** The minimap heads the list of places on a phone, for a member. */
	const mapInList = $derived(display.phone && now.kind === 'member' && people.length > 0);

	/**
	 * Where your profile is, found out the first time who you are is opened:
	 * your name in the Directory's addresses, or null when you are not in it.
	 * The Directory's code is loaded then too, not with every page. If the list
	 * can't be read (`read`), it is asked for again the next time.
	 */
	let mine = $state<{ did: string; slug: string | null; read: boolean }>();
	function whoToggled(event: ToggleEvent) {
		const did = account.did;
		if (event.newState !== 'open' || !did || (mine?.did === did && mine.read)) return;
		import('#lib/directory/load.ts')
			.then(({ loadDirectory }) => loadDirectory())
			.then(
				({ members }) => ({ slug: members.find((m) => m.did === did)?.slug ?? null, read: true }),
				() => ({ slug: null, read: false })
			)
			.then((found) => {
				if (account.did === did) mine = { did, ...found };
			});
	}
	const profile = $derived.by(() => {
		const did = account.did;
		if (!did || mine?.did !== did) return undefined;
		return mine.slug
			? { href: resolve('/directory/[account]', { account: mine.slug }), outside: false }
			: { href: client.profile(did), outside: true };
	});

	/**
	 * Which way the names roll: up going further in or across, down coming
	 * back out towards Home. It is worked out as the place changes, from
	 * how deep the last place was, which is kept beside it.
	 */
	let depthWas = untrack(() => depthOf(place));
	const way = $derived.by(() => {
		const depth = depthOf(place);
		const heading = depth < depthWas ? -1 : 1;
		depthWas = depth;
		return heading;
	});

	/** Where going back goes from here, and what that place is called and wears. */
	const back = $derived(trail.back);
	const backLook = $derived(back ? lookOf(back.at) : null);

	const paletteName = $derived(PALETTES.find((p) => p.id === theme.palette)?.name ?? '');
	const themeName = $derived(THEMES.find((t) => t.id === theme.choice)?.name ?? '');

	let go = $state<HTMLElement>();
	let who = $state<HTMLElement>();
	let look = $state<HTMLElement>();
	let notes = $state<HTMLElement>();
	let tourPop = $state<HTMLElement>();
	let placeButton = $state<HTMLElement>();
	let tourButton = $state<HTMLElement>();

	// The list of places opens under the button that asked for it, and so does the tour.
	function anchor() {
		const left = placeButton?.getBoundingClientRect().left;
		if (left !== undefined) go?.style.setProperty('--x', `${Math.round(left)}px`);
	}
	function anchorTour() {
		const left = (tourButton ?? placeButton)?.getBoundingClientRect().left;
		if (left !== undefined) tourPop?.style.setProperty('--x', `${Math.round(left)}px`);
	}

	const shut = () => {
		for (const pop of [go, who, look, notes, tourPop])
			if (pop?.matches(':popover-open')) pop.hidePopover();
	};

	/** The tour is open: in a wide window its own card, on a phone the list of places it heads. */
	function openTour() {
		const pop = display.phone ? go : tourPop;
		if (!pop || pop.matches(':popover-open')) return;
		shut();
		if (!display.phone) anchorTour();
		pop.showPopover();
		// Said here as well as when it toggles, which is a moment later: a tour that is all done goes once it is not open.
		tour.open = guide.on;
	}

	/** Seeing the tour once is enough for it to stop calling to be seen. */
	function tourToggled(event: ToggleEvent) {
		tour.open = event.newState === 'open' && guide.on;
		if (tour.open) tour.greet();
	}

	// Asked to open, once the welcome is over or by its note: as soon as it is out.
	$effect(() => {
		if (!tour.asked || !guide.on) return;
		// After whatever asked has gone: the welcome's doors, a press on the note.
		setTimeout(() => {
			openTour();
			tour.asked = false;
		}, 0);
	});

	/**
	 * A member who has never seen the tour, on Home in a wide window, is shown
	 * it once, as a visitor is shown the box for signing in: it hangs from its
	 * button and goes with the first press anywhere else. Not while anything
	 * else is open, such as the welcome, which opens it itself when it is over,
	 * and not when they have done it all already, since then it goes.
	 */
	$effect(() => {
		if (guide.progress.finished) return;
		if (!guide.on || guide.greeted || display.phone || place.up || !tourButton) return;
		untrack(() => {
			if (overview.open || document.querySelector('dialog:modal, [popover]:popover-open')) return;
			openTour();
		});
	});
	// Going somewhere puts away whatever was open. Arriving at the site is not going somewhere: nothing is open yet.
	// Going to another page folds the dock back into the mark, where it folds; moving about on one page does not.
	afterNavigate(({ type, from, to }) => {
		if (type !== 'enter') shut();
		if (from?.url.pathname !== to?.url.pathname) foldAway();
	});

	// Back from allowing posting at their server: the composer opens again, with the draft.
	$effect(() => {
		if (account.status === 'in') composer.resume();
	});

	// Where the page already holds the box for signing in, the button leads
	// to it, so that there are never two of them on the screen.
	function toForm(event: MouseEvent) {
		const form = document.querySelector<HTMLElement>('main [data-signin]');
		if (account.status === 'in' || !form?.getClientRects().length) return;
		event.preventDefault();
		form.scrollIntoView({ block: 'center' });
		form.querySelector<HTMLElement>('input, .go')?.focus({ preventScroll: true });
	}

	/**
	 * Someone whose visit starts on Home, signed out, is shown the box for
	 * signing in, once in a tab: this is a members' place, and most of the
	 * people who arrive without a sign-in are members. It hangs from its
	 * button and goes with the first press anywhere else. It is not shown to
	 * someone who starts on another page, or who was signed in and has just
	 * signed out, and a phone keeps it for when it is asked for: there it is
	 * a sheet over the page.
	 */
	const GREETED = 'simcluster:greeted';
	$effect(() => {
		const status = account.status;
		if (status === 'starting' || !who) return;
		untrack(() => {
			try {
				if (sessionStorage.getItem(GREETED)) return;
				sessionStorage.setItem(GREETED, '1');
			} catch {
				// Nowhere to remember that it has been shown: better not shown than shown every time.
				return;
			}
			if (status !== 'out' || display.phone || place.up) return;
			if (overview.open || document.querySelector('dialog:modal')) return;
			who?.showPopover();
		});
	});

	/** The bell: for anyone signed in, and for a visitor only while there is something announced. */
	const bell = $derived(account.status === 'in' || notifications.announcements.length > 0);
	const fresh = $derived(notifications.unread);

	/** While the panel is open, what is in it counts as read, and what was new stays marked as new. */
	let stopWatching: (() => void) | null = null;
	function notesToggled(event: ToggleEvent) {
		if (event.newState === 'open') {
			stopWatching?.();
			stopWatching = notifications.watch();
		} else {
			stopWatching?.();
			stopWatching = null;
		}
	}

	/**
	 * The dock folded into the mark, where that is chosen (dockfold.svelte.ts).
	 * A phone's only: a wide window has no dock. `folded` is whether the mark
	 * alone is showing.
	 */
	const folding = $derived(display.phone && dockFold.mode === 'folded');
	const folded = $derived(folding && !dockFold.out);
	let dockBox = $state<HTMLElement>();
	let markAlone = $state<HTMLElement>();

	/** Out of the mark. A focus on the mark goes to where you are, so it is not lost as the mark goes. */
	function unfold() {
		const focused = document.activeElement === markAlone;
		dockFold.out = true;
		if (focused) void tick().then(() => placeButton?.focus({ preventScroll: true }));
	}

	/** Back into the mark, and a focus on the dock goes back to the mark with it. */
	function foldAway() {
		if (!dockFold.out) return;
		const focused = !!dockBox?.contains(document.activeElement);
		dockFold.out = false;
		if (focused) void tick().then(() => markAlone?.focus({ preventScroll: true }));
	}

	/** Something the dock opened, over the page: a sheet, the composer, the overview. */
	const OVER = ':is([popover=""], [popover="auto"]):popover-open, dialog:modal';
	/** A box to type in, among the page's tools on the dock. */
	const FIELD = 'input, textarea, select, [contenteditable]';
	/** How far the page scrolls under the dock before it folds again, in pixels. */
	const SCROLL_AWAY = 48;

	/*
	 * Out of the mark, the dock is there for a moment. It goes back at a
	 * press anywhere but on it, once the page has scrolled a little either
	 * way, and at Escape. Not while something it opened is over the page,
	 * which a press outside puts away first, and not on scrolling while
	 * something is being typed in the page's tools on it, since bringing the
	 * keyboard up can scroll the page by itself.
	 */
	$effect(() => {
		if (!folding || !dockFold.out) return;
		const from = window.scrollY;
		const over = () => document.querySelector(OVER) !== null;
		const typing = () => {
			const focus = document.activeElement;
			return !!focus && !!dockBox?.contains(focus) && focus.matches(FIELD);
		};
		const down = (event: PointerEvent) => {
			const at = event.target as Node;
			if (dockBox?.contains(at) || markAlone?.contains(at) || over()) return;
			foldAway();
		};
		const scrolled = () => {
			if (Math.abs(window.scrollY - from) > SCROLL_AWAY && !typing() && !over()) foldAway();
		};
		// Before a sheet hears it, so that an Escape that puts a sheet away does only that.
		const key = (event: KeyboardEvent) => {
			if (event.key === 'Escape' && !over()) foldAway();
		};
		window.addEventListener('pointerdown', down, true);
		window.addEventListener('scroll', scrolled, { passive: true });
		window.addEventListener('keydown', key, true);
		return () => {
			window.removeEventListener('pointerdown', down, true);
			window.removeEventListener('scroll', scrolled);
			window.removeEventListener('keydown', key, true);
		};
	});

	/*
	 * A dialog gives focus back to what opened it as it closes. When that was
	 * in the dock, and the dock folded while the dialog was open (the
	 * overview can fold it, or change its corner), it is out of reach, and
	 * focus is left in the closed dialog, or on nothing: the mark takes it.
	 * Only then: a dock that folds with no dialog open leaves focus be.
	 */
	$effect(() => {
		if (!folded || !document.querySelector('dialog:modal')) return;
		const closed = (event: Event) => {
			const focus = document.activeElement;
			const left = !focus || focus === document.body;
			if (left || (event.target as Node).contains(focus)) markAlone?.focus({ preventScroll: true });
		};
		document.addEventListener('close', closed, { capture: true, once: true });
		return () => document.removeEventListener('close', closed, true);
	});

	/** Where a place in the list of places has keys that go there, they are named beside it. */
	const goKeys = (path: string) => goingTo(path)?.id;

	/** The two arrows on the way back: one going, one coming back. */
	const SWAP = 'M2.75 5.5h9.5M9.75 3l2.5 2.5-2.5 2.5M13.25 10.5h-9.5M6.25 8l-2.5 2.5 2.5 2.5';
</script>

<a class="skip" href="#main">Skip to the page</a>

<!--
  A page runs on under the tools: under the dock on a phone, under the two
  corners in a wide window. This keeps its lines from showing round them.
-->
<div
	class="fade"
	data-home={place.up ? undefined : ''}
	data-moved={(scrollY.current ?? 0) > 0 ? '' : undefined}
	data-folded={folded || undefined}
	aria-hidden="true"
></div>

<!--
  The dock folded into the mark, on a phone where that is chosen: pressed,
  the dock comes out of it. The bell is folded away with the rest, so how
  many notifications are new is on the mark's corner instead, and so is the
  tour's dot until the tour has been seen.
-->
{#if folding}
	<button
		class="mark-alone"
		type="button"
		data-side={dockFold.side}
		bind:this={markAlone}
		inert={!folded}
		aria-expanded="false"
		aria-controls="site-dock"
		onclick={unfold}
	>
		<Logo waiting={busy.any || navigating.to !== null} />
		<span class="sr-only">
			simcluster: the site's tools{fresh ? `, ${fresh} new notifications` : ''}
		</span>
		{#if fresh}
			<span class="count mono" aria-hidden="true">{fresh > 9 ? '9+' : fresh}</span>
		{:else if guide.on && !guide.greeted}
			<i class="tour-dot" aria-hidden="true"></i>
		{/if}
	</button>
{/if}

<div
	class="dock"
	id="site-dock"
	data-fold={folding ? (folded ? 'folded' : 'out') : undefined}
	data-side={folding ? dockFold.side : undefined}
	inert={folded}
	bind:this={dockBox}
>
	{#if display.phone && dock.tools}
		<div
			class="dock-strip"
			role="toolbar"
			aria-label={dock.label}
			data-room={place.room ? '' : undefined}
			style:--room={place.room?.color}
		>
			{@render dock.tools()}
		</div>
	{/if}
	<!--
	  The site's mark, off Home: beside the way-finding in a wide window, and
	  first of the buttons on a phone, so that where you are has the dock's
	  left end to itself. On Home the mark is in the middle of the rooms
	  (src/lib/floor/Centre.svelte).
	-->
	{#snippet mark(show: boolean)}
		{#if show}
			<button
				class="mark"
				type="button"
				aria-haspopup="dialog"
				title={keys.titleOf('Search and overview', 'overview')}
				aria-keyshortcuts={keys.ariaFor('overview')}
				onclick={() => overview.show()}
				in:fold={{ axis: 'x' }}
				out:fold={{ axis: 'x' }}
			>
				<!-- The mark waits while anything on the page is waited for, or the next page is. -->
				<Logo waiting={busy.any || navigating.to !== null} />
				<span class="sr-only">simcluster: search and overview</span>
			</button>
		{/if}
	{/snippet}
	<header class="site" data-home={place.up ? undefined : ''}>
		<div class="lead">
			{@render mark(!!place.up && !display.phone)}

			<nav class="way" aria-label="Where you are">
				{#if place.up}
					<a
						class="up"
						href={resolve(place.up.href)}
						in:fold={{ axis: 'x' }}
						out:fold={{ axis: 'x' }}
					>
						<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
							<path
								d="M13 8H4m3.5-3.5L4 8l3.5 3.5"
								fill="none"
								stroke="currentColor"
								stroke-width="1.6"
							/>
						</svg>
						<span class="up-name">
							<span class="sr-only">Up to </span><Roll value={place.up.label} {way} />
						</span>
					</a>
				{/if}
				<button
					class="place"
					type="button"
					popovertarget="site-go"
					bind:this={placeButton}
					style:--room={place.sub ? subColor(place.sub) : place.room?.color}
				>
					{#if place.room}
						<i class="swatch" aria-hidden="true" in:fold={{ axis: 'x' }} out:fold={{ axis: 'x' }}
						></i>
					{:else if !place.up}
						<!-- Home has a house where a room has its ink. -->
						<span class="house" in:fold={{ axis: 'x' }} out:fold={{ axis: 'x' }}><HomeIcon /></span>
					{/if}
					<span class="place-name">
						<span class="sr-only">You are in </span><Roll value={place.name} {way} />
					</span>
					<span class="sr-only">. Go somewhere else</span>
					<svg class="chevron" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
						<path d="m4 6.5 4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" />
					</svg>
					{#if guide.on && !guide.greeted && display.phone}
						<i class="tour-dot" aria-hidden="true"></i>
						<span class="sr-only">, and the tour</span>
					{/if}
				</button>
			</nav>

			<!-- Back to the last place, and again to come back here. Not on a phone: the list of places has it there. -->
			{#if back && backLook}
				<a
					class="back"
					href={back.href}
					title={keys.titleOf(
						`Jump back to ${backLook.name}${back.title ? `: ${back.title}` : ''}`,
						'back'
					)}
					aria-keyshortcuts={keys.ariaFor('back')}
					style:--room={backLook.color}
					onclick={(event) => trail.press(event, back)}
					in:fold={{ axis: 'x' }}
					out:fold={{ axis: 'x' }}
				>
					<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
						<path d={SWAP} fill="none" stroke="currentColor" stroke-width="1.5" />
					</svg>
					{#if backLook.color}<i class="swatch" aria-hidden="true"></i>{/if}
					<span class="back-name">
						<span class="sr-only">Jump back to </span><Roll value={backLook.name} />
					</span>
				</a>
			{/if}

			{#if guide.on && !display.phone}
				<button
					class="tour-btn"
					type="button"
					popovertarget="site-tour"
					bind:this={tourButton}
					aria-label="Tour: {guide.progress.seen} of {guide.progress.rooms.length} rooms, {guide
						.progress.done} of {guide.progress.tasks.length} things tried"
					in:fold={{ axis: 'x' }}
					out:fold={{ axis: 'x' }}
				>
					<span class="tour-word">Tour</span>
					<TourBar rooms={guide.progress.rooms} size="small" leaving={tour.leaving} />
					{#if !guide.greeted}<i class="tour-dot" aria-hidden="true"></i>{/if}
				</button>
			{/if}
		</div>

		<div class="tools">
			{@render mark(!!place.up && display.phone)}
			<a
				class="btn about"
				data-size="small"
				href={resolve(ABOUT.path)}
				title={keys.titleOf('About the simcluster', 'go-about')}
				aria-label="About the simcluster"
				aria-current={page.url.pathname.startsWith(ABOUT.path) ? 'page' : undefined}
			>
				<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
					<circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="1.5" />
					<path
						d="M8 7.2v4M8 4.6v.2"
						fill="none"
						stroke="currentColor"
						stroke-width="1.7"
						stroke-linecap="round"
					/>
				</svg>
			</a>
			{#if account.status === 'in'}
				<button
					class="btn compose"
					data-size="small"
					type="button"
					aria-haspopup="dialog"
					title={keys.titleOf('Post to Bluesky', 'post')}
					aria-keyshortcuts={keys.ariaFor('post')}
					onclick={() => composer.show()}
				>
					<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
						<path
							d="M10.5 2.5 13.5 5.5 6 13H3v-3zM9 4l3 3"
							fill="none"
							stroke="currentColor"
							stroke-width="1.5"
							stroke-linejoin="round"
						/>
					</svg>
					<span class="compose-name">Post<span class="sr-only"> to Bluesky</span></span>
				</button>
			{/if}
			{#if bell}
				<button
					class="btn bell"
					data-size="small"
					type="button"
					popovertarget="site-notes"
					title={keys.titleOf('Notifications', 'notifications')}
					aria-keyshortcuts={keys.ariaFor('notifications')}
					aria-label={fresh ? `Notifications, ${fresh} new` : 'Notifications'}
					in:fold={{ axis: 'x' }}
				>
					<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
						<path
							d="M4 11.5V7a4 4 0 0 1 8 0v4.5l1 1.2H3zM6.5 14a1.6 1.6 0 0 0 3 0"
							fill="none"
							stroke="currentColor"
							stroke-width="1.5"
							stroke-linejoin="round"
						/>
					</svg>
					{#if fresh}
						<span class="count mono" aria-hidden="true">{fresh > 9 ? '9+' : fresh}</span>
					{/if}
				</button>
			{/if}
			<button
				class="btn theme"
				data-size="small"
				type="button"
				popovertarget="site-look"
				title="Appearance"
				aria-label="Appearance: {paletteName}, {themeName.toLowerCase()}"
			>
				<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
					<circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="1.5" />
					<path d="M8 2a6 6 0 0 1 0 12z" fill="currentColor" />
				</svg>
			</button>
			<button
				class="btn who"
				data-size="small"
				data-out={account.status === 'out' || undefined}
				type="button"
				popovertarget="site-who"
				onclick={toForm}
			>
				{#if account.status === 'in' && !account.unnamed}
					<Disc author={{ id: account.did ?? '', name: account.name }} size={24} />
					<span class="who-name">{account.name}</span>
				{:else if account.status !== 'out'}
					<!--
					  This lasts past the first moment only when the browser kept a
					  sign-in, so what is on its way is most likely a face and a name.
					-->
					<i class="bone disc" data-shape="disc" aria-hidden="true"></i>
					<span class="who-name">
						<i class="bone" style:--bone-w="5.5em" aria-hidden="true"></i>
					</span>
					<span class="sr-only">
						{account.status === 'in' ? 'Your account' : 'Checking whether you are signed in'}
					</span>
				{:else}
					Sign in
				{/if}
			</button>
		</div>
	</header>
</div>

<div
	id="site-go"
	class="pop go"
	popover
	bind:this={go}
	onbeforetoggle={anchor}
	ontoggle={display.phone ? tourToggled : undefined}
>
	<!-- On a phone only: a heading, and the way to put the sheet away. -->
	<div class="go-head">
		<p class="pop-title">Go to</p>
		<SheetClose target="site-go" />
	</div>
	<!-- The way back: at the head of the list here, and at its foot on a phone, nearest the thumb. -->
	{#if back && backLook}
		<div class="go-back">
			<a
				class="dest"
				href={back.href}
				style:--room={backLook.color}
				style:--i={0}
				onclick={(event) => {
					shut();
					trail.press(event, back);
				}}
			>
				<span class="dest-mark">
					<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
						<path d={SWAP} fill="none" stroke="currentColor" stroke-width="1.5" />
					</svg>
				</span>
				<span class="go-back-text">
					<span class="dest-name">
						Back to
						{#if backLook.color}<i class="swatch" aria-hidden="true"></i>{/if}{backLook.name}
					</span>
					{#if back.title}<span class="go-back-title">{back.title}</span>{/if}
				</span>
			</a>
		</div>
	{/if}
	<nav aria-label="Go to" {@attach fades}>
		{#if guide.on && display.phone}
			<div class="tour-head" style:--i={0}>
				<TourCard rooms={false} onjump={shut} />
			</div>
		{/if}
		{#if mapInList}
			<section class="around" aria-labelledby="site-go-around" style:--i={0}>
				<h3 id="site-go-around">
					<i class="live" data-looking={!presence.known || undefined} aria-hidden="true"></i>
					{presence.known ? `${people.length} around` : 'Looking around…'}
				</h3>
				<Minimap {people} here={presence.place} onjump={shut} />
				{#if others.length}
					<div class="around-faces"><Faces people={others} size={30} onjump={shut} /></div>
				{/if}
				<div class="around-cluster"><ActiveNow onjump={shut} /></div>
			</section>
		{/if}
		<ul>
			<li>
				<a
					class="dest"
					href={resolve('/')}
					aria-current={place.up ? undefined : 'page'}
					style:--i={0}
					onclick={shut}
				>
					<span class="dest-mark"><HomeIcon /></span>
					<span class="dest-name">{HOME_NAME}</span>
					{#if now.kind === 'member' && !presence.known}
						<span class="dest-note mono"><span>Looking around…</span></span>
					{:else if people.length}
						<span class="dest-note mono">
							<span>
								<Roll value={people.length} />
								{people.length === 1 ? 'person' : 'people'} around
							</span>
						</span>
					{/if}
					<Kbd id={goKeys('/')} quiet />
				</a>
			</li>
			<li>
				<a
					class="dest"
					href={resolve(ABOUT.path)}
					aria-current={page.url.pathname.startsWith(ABOUT.path) ? 'page' : undefined}
					style:--i={1}
					onclick={shut}
				>
					<span class="dest-mark">
						<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
							<circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="1.5" />
							<path
								d="M8 7.2v4M8 4.6v.2"
								fill="none"
								stroke="currentColor"
								stroke-width="1.7"
								stroke-linecap="round"
							/>
						</svg>
					</span>
					<span class="dest-name">{ABOUT.name}</span>
					<span class="dest-note">What is the simcluster?</span>
					<Kbd id={goKeys(ABOUT.path)} quiet />
				</a>
			</li>
			<li>
				<a
					class="dest"
					href={resolve(SETTINGS.path)}
					aria-current={page.url.pathname.startsWith(SETTINGS.path) ? 'page' : undefined}
					style:--i={2}
					onclick={shut}
				>
					<span class="dest-mark">
						<!-- Two sliders, as in the overview. -->
						<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
							<path
								d="M2.5 4.5h6m4 0h1M2.5 11.5h1m4 0h6"
								fill="none"
								stroke="currentColor"
								stroke-width="1.5"
								stroke-linecap="round"
							/>
							<circle
								cx="10.5"
								cy="4.5"
								r="2"
								fill="none"
								stroke="currentColor"
								stroke-width="1.5"
							/>
							<circle
								cx="5.5"
								cy="11.5"
								r="2"
								fill="none"
								stroke="currentColor"
								stroke-width="1.5"
							/>
						</svg>
					</span>
					<span class="dest-name">{SETTINGS.name}</span>
					<Kbd id={goKeys(SETTINGS.path)} quiet />
				</a>
			</li>
		</ul>
		<h3 style:--i={3}>Rooms</h3>
		<ul>
			{#each ROOMS as room, i (room.id)}
				{const inside = $derived(people.filter((p) => p.place === room.id).length)}
				{const toured = $derived(guide.on ? guide.seen.has(room.id) : null)}
				<li>
					<a
						class="dest"
						href={resolve(room.path)}
						aria-current={place.room?.id === room.id ? 'page' : undefined}
						style:--room={room.color}
						style:--on-room={room.on}
						style:--i={i + 4}
						onclick={shut}
					>
						<span class="dest-mark">
							<i class="swatch" data-toured={toured ?? undefined} aria-hidden="true">
								{#if toured}
									<svg viewBox="0 0 16 16" width="10" height="10">
										<path
											d="M3.5 8.5 6.5 11.5 12.5 4.5"
											fill="none"
											stroke="currentColor"
											stroke-width="2.2"
											stroke-linecap="round"
											stroke-linejoin="round"
										/>
									</svg>
								{/if}
							</i>
						</span>
						<span class="dest-name">
							{room.name}{#if toured === true}<span class="sr-only"> (been)</span>{/if}
						</span>
						{#if building(room)}
							<span class="dest-note" title="Under construction"><Wip size={12} /></span>
							<span class="sr-only">(under construction)</span>
						{:else if locked(room)}
							<span class="dest-note" title="Members only"><Lock size={12} /></span>
							<span class="sr-only">(members only)</span>
						{:else if inside}
							<span class="dest-note mono"><span><Roll value={inside} /> {room.doing}</span></span>
						{/if}
						<Kbd id={goKeys(room.path)} quiet />
					</a>
					{#if subroomsOf(room.id).length}
						<ul class="inner" aria-label="Inside {room.name}">
							{#each subroomsOf(room.id) as sub (sub.id)}
								<li>
									<a
										class="dest"
										href={resolve(sub.path)}
										aria-current={place.sub?.id === sub.id ? 'page' : undefined}
										style:--room={subColor(sub)}
										style:--i={i + 5}
										onclick={shut}
									>
										<span class="dest-mark"><i class="swatch" aria-hidden="true"></i></span>
										<span class="dest-name">{sub.name}</span>
										<Kbd id={goKeys(sub.path)} quiet />
									</a>
								</li>
							{/each}
						</ul>
					{/if}
				</li>
			{/each}
		</ul>
		<h3 style:--i={8}>The simcluster</h3>
		<ul>
			<!-- Where to say something is wrong or ask for something, from any page: the Tangled room's form, told which page it was. -->
			<li>
				<a
					class="dest"
					href={reportHref(page.url.pathname)}
					aria-current={page.url.pathname.startsWith('/tangled') && page.url.searchParams.has('new')
						? 'page'
						: undefined}
					style:--i={8}
					onclick={shut}
				>
					<span class="dest-mark">
						<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
							<path
								d="M3 3.5h10v7H7.5L4.5 13v-2.5H3z"
								fill="none"
								stroke="currentColor"
								stroke-width="1.5"
								stroke-linejoin="round"
							/>
						</svg>
					</span>
					<span class="dest-name">Report or suggest</span>
				</a>
			</li>
			<!-- The Tangled room again, by what is in it, for whoever doesn't know the name. The room's own row says when it is open. -->
			<li>
				<a class="dest" href={resolve('/tangled')} style:--i={8} onclick={shut}>
					<span class="dest-mark">
						<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
							<path
								d="M5.5 4 1.5 8l4 4M10.5 4l4 4-4 4"
								fill="none"
								stroke="currentColor"
								stroke-width="1.5"
								stroke-linejoin="round"
							/>
						</svg>
					</span>
					<span class="dest-name">The site’s code</span>
				</a>
			</li>
			{#each PAGES as p (p.path)}
				<li>
					<a
						class="dest"
						href={resolve(p.path)}
						aria-current={page.url.pathname.startsWith(p.path) ? 'page' : undefined}
						style:--i={8}
						onclick={shut}
					>
						<span class="dest-mark"></span>
						<span class="dest-name">{p.name}</span>
						<Kbd id={goKeys(p.path)} quiet />
					</a>
				</li>
			{/each}
		</ul>
	</nav>
</div>

<!-- The tour, in a wide window: what its button opens. On a phone it heads the list of places. -->
<div
	id="site-tour"
	class="pop tour"
	popover
	bind:this={tourPop}
	onbeforetoggle={anchorTour}
	ontoggle={tourToggled}
>
	{#if guide.on}
		<TourCard onjump={shut} />
	{/if}
</div>

<div
	id="site-who"
	class="pop"
	data-form={account.status === 'in' ? undefined : ''}
	popover
	bind:this={who}
	ontoggle={whoToggled}
>
	{#if account.status === 'in'}
		<!-- Who you are, and the way to your profile: a link once it is known where that is. -->
		{#snippet me()}
			<Disc author={{ id: account.did ?? '', name: account.name }} size={40} />
			<span class="me-text">
				<span class="pop-title">{account.name}</span>
				{#if account.handle && account.handle !== account.name}
					<span class="small muted mono">@{account.handle}</span>
				{/if}
			</span>
			{#if profile}
				<span class="me-go small">
					{profile.outside ? `Profile ${client.inApp}` : 'Your profile'}
					<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
						{#if profile.outside}
							<path
								d="M6 3.5h6.5V10M12.25 3.75 4 12"
								fill="none"
								stroke="currentColor"
								stroke-width="1.5"
							/>
						{:else}
							<path
								d="M3 8h9.5M9 4.5 12.5 8 9 11.5"
								fill="none"
								stroke="currentColor"
								stroke-width="1.5"
							/>
						{/if}
					</svg>
				</span>
			{:else}
				<i class="bone me-go" style:--bone-w="5.5em" aria-hidden="true"></i>
			{/if}
		{/snippet}
		<div class="me-row">
			{#if profile && !profile.outside}
				<a class="me" href={profile.href} onclick={shut}>{@render me()}</a>
			{:else if profile}
				<a class="me" href={profile.href} rel="noopener noreferrer" onclick={shut}>
					{@render me()}
				</a>
			{:else}
				<div class="me">{@render me()}</div>
			{/if}
			<SheetClose target="site-who" />
		</div>
		{#if now.kind === 'member'}
			<p class="small">{group.memberLine}</p>
			<div class="presence">
				<PresenceChoice />
			</div>
		{:else if now.kind === 'outsider'}
			<p class="small">
				The members’ rooms open once you’re in the group.
				{group.invites.length ? 'You have an invitation waiting.' : ''}
			</p>
		{:else if now.kind === 'unknown'}
			<p class="small">{now.error}</p>
		{:else if now.kind === 'checking'}
			<p class="small muted">{now.text}</p>
		{/if}
		{#if account.stale}
			<p class="small">
				This site now asks for more than your sign-in allows. Sign in again to grant it.
			</p>
		{/if}
		<div class="row">
			<a class="btn" data-size="small" href={resolve('/group')} onclick={shut}>The group</a>
			{#if moderation.moderates}
				<a class="btn" data-size="small" href={resolve('/backroom')} onclick={shut}>Back room</a>
			{/if}
			<a class="btn" data-size="small" href={resolve('/settings')} onclick={shut}>Settings</a>
			{#if account.stale}
				<button
					class="btn"
					data-size="small"
					type="button"
					disabled={account.busy}
					onclick={() => account.signInAgain()}
				>
					Sign in again
				</button>
			{/if}
			<button
				class="btn"
				data-size="small"
				type="button"
				disabled={account.busy}
				onclick={() => account.signOut()}
			>
				Sign out
			</button>
		</div>
	{:else}
		<SignIn framed={false} />
	{/if}
	<!-- On a phone the dock has no room for a button of its own for this. -->
	<details class="look-fold">
		<summary>
			<span>Appearance</span>
			<span class="mono muted">{paletteName} · {themeName.toLowerCase()}</span>
		</summary>
		<div class="look-body">
			<Appearance />
			<a
				class="btn more"
				data-size="small"
				data-kind="quiet"
				href={resolve('/settings')}
				onclick={shut}
			>
				All settings
			</a>
		</div>
	</details>
</div>

<!-- Each is loaded the first time someone opens it. -->
{#if composer.wanted}
	{#await import('#lib/bluesky/Composer.svelte') then loaded}
		<loaded.default />
	{:catch}
		<Unloaded
			onclose={() => {
				composer.hide();
				composer.wanted = false;
			}}
		/>
	{/await}
{/if}
{#if overview.wanted}
	{#await import('./Overview.svelte') then loaded}
		<loaded.default />
	{:catch}
		<Unloaded
			onclose={() => {
				overview.hide();
				overview.wanted = false;
			}}
		/>
	{/await}
{/if}

<div
	id="site-notes"
	class="pop notes"
	popover
	bind:this={notes}
	ontoggle={notesToggled}
	aria-label="Notifications"
>
	<div class="notes-head">
		<p class="pop-title">Notifications</p>
		<a
			class="btn"
			data-size="small"
			data-kind="quiet"
			href={resolve('/notifications')}
			onclick={shut}
		>
			Full page
		</a>
		<SheetClose target="site-notes" />
	</div>
	<div class="notes-filter"><NoteFilter compact /></div>
	<div class="notes-body" {@attach fades}>
		<NoteList limit={8} compact filter={notifications.view} onpick={shut} />
	</div>
</div>

<div id="site-look" class="pop" popover bind:this={look}>
	<p class="pop-title">Appearance</p>
	<Appearance />
	<a
		class="btn more"
		data-size="small"
		data-kind="quiet"
		href={resolve('/settings')}
		onclick={shut}
	>
		All settings
	</a>
</div>

<style>
	/* For the keyboard: past the tools, to the page. */
	.skip {
		position: fixed;
		top: 8px;
		left: 8px;
		z-index: 40;
		padding: 8px 12px;
		font-weight: 600;
		color: var(--text-on-accent);
		background: var(--fill-primary);
		border-radius: var(--radius-control);
		transform: translateY(-200%);
	}

	.skip:focus {
		transform: none;
	}

	/* In a wide window the dock is only the strip the tools stand in: the wrapper makes no box. */
	.dock {
		display: contents;
	}

	/*
	 * The strip along the top that the tools stand in. It is as tall as the
	 * site's bar was (--bar-h) and has nothing of its own to show: no paper,
	 * no rule. It takes no presses either, so whatever is under it between
	 * the two corners can still be reached: only the tools themselves do.
	 * A page that wants to run under it pulls itself up by its height (Home's
	 * canvas does, and a room's paper).
	 */
	.site {
		position: sticky;
		top: 0;
		z-index: 20;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		height: var(--bar-h);
		padding: 0 var(--tool-edge);
		pointer-events: none;
	}

	.site > * {
		pointer-events: auto;
	}

	/*
	 * While the page changes the tools are drawn apart from it, so they stay
	 * put and what changes in them is seen changing (src/motion.css,
	 * src/lib/ui/travel.ts).
	 */
	:global(html[data-travel]) .site {
		view-transition-name: site-bar;
	}

	/*
	 * A page that has been scrolled has its lines pass under the tools. This
	 * is the page's paper laid over them there, fading out at its foot, so
	 * the tools are read against paper and not against what is passing. At
	 * the top of a page there is nothing passing and it is not drawn, so it
	 * never is on a page too short to scroll; it fades in once the page has
	 * moved. The scroll is read by script, as for a room's name
	 * (src/lib/ui/RoomShell.svelte). Home does not scroll, so it has none.
	 */
	.fade {
		position: fixed;
		inset: 0 0 auto;
		z-index: 19;
		height: calc(var(--bar-h) + 12px);
		background: linear-gradient(to bottom, var(--bg-primary) var(--bar-h), transparent);
		pointer-events: none;
		opacity: 0;
		transition: opacity var(--motion-quick) var(--ease-soft);
	}

	.fade[data-moved] {
		opacity: 1;
	}

	.fade[data-home] {
		display: none;
	}

	/* ─── The corner for getting about ─── */

	.lead {
		display: flex;
		align-items: center;
		gap: 6px;
		min-width: 0;
	}

	/* The site's mark, as a button: it opens the overview. */
	.mark {
		--logo-size: 24px;
		display: grid;
		flex: none;
		place-items: center;
		width: 38px;
		height: 37px;
		padding: 0;
		color: var(--text-primary);
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-medium);
		border-radius: var(--radius-control);
		box-shadow: var(--shadow-tool);
		cursor: pointer;
		transition:
			background var(--motion-quick) var(--ease-soft),
			border-color var(--motion-quick) var(--ease-soft);
	}

	@media (hover: hover) {
		.mark:hover {
			background: var(--bg-secondary);
			border-color: var(--border-strong);
		}
	}

	/* Up, and where you are: two halves of one control. */
	.way {
		display: flex;
		min-width: 0;
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-medium);
		border-radius: var(--radius-control);
		box-shadow: var(--shadow-tool);
	}

	.up,
	.place {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
		height: 34px;
		padding: 0 12px;
		font-size: 0.9rem;
		font-weight: 600;
		line-height: 1;
		white-space: nowrap;
		color: var(--text-primary);
		text-decoration: none;
		background: none;
		border: 0;
		border-radius: calc(var(--radius-control) - 1px);
		cursor: pointer;
		transition: background var(--motion-quick) var(--ease-soft);
	}

	.up {
		flex: none;
		padding-left: 9px;
		color: var(--text-secondary);
		border-right: 1px solid var(--border-medium);
		border-top-right-radius: 0;
		border-bottom-right-radius: 0;
	}

	.up svg {
		flex: none;
	}

	@media (hover: hover) {
		.up:hover,
		.place:hover {
			color: var(--text-primary);
			background: var(--bg-secondary);
		}
	}

	.up-name,
	.place-name {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.chevron {
		flex: none;
		margin-left: -2px;
		color: var(--text-tertiary);
		transition: rotate var(--motion-quick) var(--ease-soft);
	}

	.dock:has(~ #site-go:popover-open) .chevron {
		rotate: 180deg;
	}

	.swatch {
		flex: none;
		width: 12px;
		height: 12px;
		background: var(--room);
		border-radius: min(3px, var(--radius-control));
		/* From one room to the next, the swatch takes the new room's ink. */
		transition: background var(--motion-panel) var(--ease-soft);
	}

	.house {
		display: inline-flex;
		flex: none;
		color: var(--text-secondary);
	}

	/*
	 * The way back: a control of its own beside the way-finding, as tall as
	 * the mark, with the ink of the place it goes to. It is narrower than the
	 * name of where you are can be, so a long name gives way first here.
	 */
	.back {
		display: inline-flex;
		flex: 0 1 auto;
		align-items: center;
		gap: 8px;
		min-width: 0;
		max-width: 14em;
		height: 37px;
		padding: 0 12px 0 10px;
		font-size: 0.9rem;
		font-weight: 600;
		line-height: 1;
		white-space: nowrap;
		color: var(--text-secondary);
		text-decoration: none;
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-medium);
		border-radius: var(--radius-control);
		box-shadow: var(--shadow-tool);
		transition:
			background var(--motion-quick) var(--ease-soft),
			border-color var(--motion-quick) var(--ease-soft),
			color var(--motion-quick) var(--ease-soft);
	}

	.back svg {
		flex: none;
	}

	.back-name {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		color: var(--text-primary);
	}

	@media (hover: hover) {
		.back:hover {
			color: var(--text-primary);
			background: var(--bg-secondary);
			border-color: var(--border-strong);
		}
	}

	/*
	 * The tour's button, beside the way-finding: its name and the bar of the
	 * rooms, in a box as tall as the way-finding's and with the same shadow.
	 */
	.tour-btn {
		position: relative;
		display: inline-flex;
		flex: none;
		align-items: center;
		gap: 8px;
		height: 37px;
		padding: 0 12px 0 11px;
		font-size: 0.9rem;
		font-weight: 600;
		color: var(--text-primary);
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-medium);
		border-radius: var(--radius-control);
		box-shadow: var(--shadow-tool);
		cursor: pointer;
		transition:
			background var(--motion-quick) var(--ease-soft),
			border-color var(--motion-quick) var(--ease-soft);
	}

	@media (hover: hover) {
		.tour-btn:hover {
			background: var(--bg-secondary);
			border-color: var(--border-strong);
		}
	}

	.dock:has(~ #site-tour:popover-open) .tour-btn {
		border-color: var(--border-strong);
	}

	/* Until the tour has been seen once: a dot on the corner of what opens it, as the bell has its count. */
	.tour-dot {
		position: absolute;
		top: -4px;
		right: -4px;
		width: 10px;
		height: 10px;
		background: var(--text-accent);
		border: 2px solid var(--bg-elevated);
		border-radius: 50%;
	}

	/*
	 * In the list of places, while the tour is out, a room's swatch is ticked
	 * once it has been gone into, and an outline in its ink until then.
	 */
	.swatch[data-toured] {
		display: grid;
		place-items: center;
		width: 14px;
		height: 14px;
		color: var(--on-room);
	}

	.swatch[data-toured='false'] {
		background: none;
		box-shadow: inset 0 0 0 1.5px var(--room);
	}

	/* ─── The corner for you ─── */

	.tools {
		display: flex;
		flex: none;
		align-items: center;
		gap: 6px;
		margin-left: auto;
	}

	/* Each stands alone over the page, so each is as tall as the way-finding beside it and casts the same shadow. */
	.tools > .btn {
		min-height: 37px;
		box-shadow: var(--shadow-tool);
	}

	.theme,
	.about {
		width: 38px;
		padding: 0;
	}

	.bell {
		position: relative;
		width: 38px;
		padding: 0;
	}

	/* How many are new: a small tab on the bell's corner. */
	.count {
		position: absolute;
		top: -6px;
		right: -6px;
		display: grid;
		place-items: center;
		min-width: 18px;
		height: 18px;
		padding: 0 4px;
		font-size: calc(0.7rem * var(--mono-scale));
		font-weight: 700;
		line-height: 1;
		color: var(--text-on-accent);
		background: var(--fill-primary);
		border: 2px solid var(--bg-primary);
		border-radius: 9px;
		animation: arrive var(--motion-panel) var(--ease-soft);
	}

	/*
	 * The notifications are a longer read than the other panels: wider, and
	 * they scroll. As with the list of places, the box keeps its edge and its
	 * shadow, its heading stays put, and the list under it is what scrolls,
	 * fading at an edge with more past it.
	 */
	.notes {
		width: min(420px, calc(100vw - 2 * var(--tool-edge)));
		max-height: calc(100dvh - var(--bar-h) - 16px);
	}

	/* Stronger than the rule that pads every panel, which comes later. */
	.pop.notes {
		padding: 0;
	}

	.pop.notes:popover-open {
		display: flex;
		flex-direction: column;
		gap: 0;
	}

	.notes-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		padding: 16px 16px 4px;
	}

	.notes-head .pop-title {
		margin-right: auto;
	}

	.notes-filter:not(:empty) {
		padding: 4px 16px 0;
	}

	.notes-body {
		min-height: 0;
		padding: 8px 16px 16px;
		overflow-y: auto;
		overscroll-behavior: contain;
	}

	/* Signed out, signing in is the one thing to do here. */
	.who[data-out] {
		padding: 0 14px;
		color: var(--text-on-accent);
		background: var(--fill-primary);
		border-color: var(--fill-primary);
	}

	@media (hover: hover) {
		.who[data-out]:hover {
			color: var(--text-on-accent);
			background: var(--fill-primary-hover);
			border-color: var(--fill-primary-hover);
		}
	}

	.compose {
		gap: 6px;
	}

	.who {
		gap: 8px;
		max-width: 16em;
	}

	.who:has(:global(.disc)) {
		padding-left: 4px;
	}

	.who-name {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	/* Whoever it turns out to be comes in where the bones stood. */
	.who > :global(.disc),
	.who-name {
		animation: arrive var(--motion-panel) var(--ease-soft);
	}

	.who .bone.disc {
		--bone-s: 24px;
	}

	@keyframes arrive {
		from {
			opacity: 0;
		}
	}

	/* ─── What the tools open ─── */

	.pop {
		position: fixed;
		inset: calc(var(--bar-h) - 4px) var(--tool-edge) auto auto;
		width: min(380px, calc(100vw - 2 * var(--tool-edge)));
		/* The handle suggestions hang below the box. */
		overflow: visible;
		margin: 0;
		padding: 16px;
		color: var(--text-primary);
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-strong);
		border-radius: var(--radius-card);
		box-shadow: var(--shadow-pop);
		/*
		 * It unrolls from the tools, out of the button that asked for it, and
		 * rolls back up quicker than it came. Rolled up, all of it is cut away
		 * from the far edge to the near one; open, nothing is, with room left
		 * round it for its shadow. Once it is open the cut is gone, so the
		 * handle suggestions can hang below the box.
		 */
		--rolled: inset(-24px -24px 100% -24px);
		--open: inset(-24px);
		transition:
			overlay var(--motion-quick) allow-discrete,
			display var(--motion-quick) allow-discrete;
		animation: pop-shut var(--motion-quick) var(--ease-exit) both;
	}

	.pop:popover-open {
		display: grid;
		gap: 12px;
		animation: pop-open var(--motion-panel) var(--ease-soft);
	}

	@keyframes pop-open {
		from {
			clip-path: var(--rolled);
		}

		to {
			clip-path: var(--open);
		}
	}

	@keyframes pop-shut {
		from {
			clip-path: var(--open);
			opacity: 1;
		}

		to {
			clip-path: var(--rolled);
			opacity: 0.3;
		}
	}

	/*
	 * What is in it follows the unrolling in turn: the first eight things, and
	 * the rest with the eighth. Each is held back before its turn and let go
	 * once it has come in. One held after it had come in would be a layer of
	 * its own for as long as the box was open, drawn over whatever hangs out
	 * of the things before it: the handle suggestions under the sign-in
	 * field, covered by the Appearance row under them.
	 */
	.pop:not(.go):popover-open > :global(*),
	.go:popover-open .around,
	.go:popover-open .dest,
	.go:popover-open h3 {
		animation: row-in var(--motion-quick) var(--ease-soft) backwards;
		animation-delay: calc(50ms + min(var(--i, 0), 8) * 22ms);
	}

	.pop:popover-open > :global(:nth-child(2)) {
		--i: 1;
	}

	.pop:popover-open > :global(:nth-child(3)) {
		--i: 2;
	}

	.pop:popover-open > :global(:nth-child(4)) {
		--i: 3;
	}

	.pop:popover-open > :global(:nth-child(n + 5)) {
		--i: 4;
	}

	@keyframes row-in {
		from {
			opacity: 0;
		}
	}

	.pop-title {
		font-size: 1.06rem;
		font-weight: 700;
	}

	/* Who you are, at the head of what your disc opens, and the way to your profile. */
	.me-row {
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.me-row > .me {
		flex: 1;
		min-width: 0;
	}

	.me {
		display: flex;
		align-items: center;
		gap: 12px;
		margin: -6px -8px 0;
		padding: 6px 8px;
		color: inherit;
		text-decoration: none;
		border: var(--edge) solid transparent;
		border-radius: var(--radius-control);
	}

	a.me:hover {
		background: var(--bg-secondary);
	}

	.me-text {
		display: grid;
		flex: 1;
		min-width: 0;
	}

	.me-text > * {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.me-go {
		display: inline-flex;
		flex: none;
		align-items: center;
		gap: 4px;
		font-weight: 600;
		color: var(--text-accent);
	}

	/* Who sees where you are, set apart from who you are. */
	.presence {
		padding-top: 12px;
		border-top: var(--edge) solid var(--border-subtle);
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}

	/*
	 * The list of places, under the button that names this one. The box keeps
	 * its edge and its shadow, and the list inside it is what scrolls, so the
	 * list can fade at the edges where there are more places past them.
	 */
	.go {
		inset: calc(var(--bar-h) - 4px) auto auto var(--x, var(--tool-edge));
		width: min(300px, calc(100vw - 2 * var(--tool-edge)));
		max-height: calc(100dvh - var(--bar-h) - 8px);
		padding: 0;
	}

	.go:popover-open {
		display: flex;
		flex-direction: column;
	}

	/* The tour's card, under its button: it scrolls within the window when the window is short. */
	.tour {
		inset: calc(var(--bar-h) - 4px) auto auto var(--x, var(--tool-edge));
		width: min(340px, calc(100vw - 2 * var(--tool-edge)));
		max-height: calc(100dvh - var(--bar-h) - 8px);
		overflow-y: auto;
		overscroll-behavior: contain;
	}

	/* On a phone, the tour heads the list of places, set off from it as the minimap is. */
	.tour-head {
		margin-bottom: 4px;
		padding: 4px 8px 14px;
		border-bottom: var(--edge) solid var(--border-subtle);
	}

	.go:popover-open .tour-head {
		animation: row-in var(--motion-quick) var(--ease-soft) backwards;
		animation-delay: 50ms;
	}

	/* The list's heading and its way out: on a phone only, where the list is a sheet (below). */
	.go-head {
		display: none;
	}

	.go nav {
		display: grid;
		gap: 2px;
		padding: 8px;
		overflow-y: auto;
		overscroll-behavior: contain;
	}

	.go h3 {
		margin: 10px 8px 4px;
	}

	/* On a phone, for a member: the minimap at the head of the list, set off from the places under it. */
	.around {
		display: grid;
		gap: 8px;
		margin-bottom: 4px;
		padding: 0 8px 12px;
		border-bottom: var(--edge) solid var(--border-subtle);
	}

	.go .around h3 {
		display: flex;
		align-items: center;
		gap: 7px;
		margin: 6px 0 0;
	}

	.live {
		width: 8px;
		height: 8px;
		background: var(--status-live);
		border-radius: 50%;
	}

	/* For a thumb. */
	.around-faces {
		--face: 40px;
	}

	/* How many in the cluster are active now (src/lib/floor/ActiveNow.svelte): its dot under the heading's. */
	.around-cluster {
		margin: 0 -8px;
	}

	.go ul {
		display: grid;
		gap: 1px;
	}

	/* The mark and the name, then whatever is said about the place, and its keys. */
	.dest {
		display: grid;
		grid-auto-flow: column;
		grid-template-columns: 26px minmax(0, 1fr);
		grid-auto-columns: auto;
		align-items: center;
		gap: 8px;
		min-height: 40px;
		padding: 0 10px 0 8px;
		font-weight: 600;
		color: var(--text-primary);
		text-decoration: none;
		border: var(--edge) solid transparent;
		border-radius: var(--radius-control);
	}

	.dest:hover {
		background: var(--bg-secondary);
	}

	.dest[aria-current='page'] {
		background: var(--accent-soft);
		border-color: var(--accent-soft-border);
	}

	.dest-mark {
		display: grid;
		justify-items: center;
		color: var(--text-secondary);
	}

	/* The rooms inside a room hang under it, on a rule that ties them to it. */
	.inner {
		margin: 2px 0 4px 20px;
		padding-left: 6px;
		border-left: 1.5px solid var(--border-medium);
	}

	.inner .dest {
		min-height: 34px;
		font-weight: 550;
	}

	.inner .swatch {
		width: 9px;
		height: 9px;
		border-radius: 50%;
	}

	.dest-note {
		display: inline-flex;
		font-size: calc(0.82rem * var(--mono-scale));
		font-weight: 500;
		color: var(--text-tertiary);
	}

	/*
	 * The way back, pinned at the end of the list nearest the button that
	 * opened it: the head here, under the tools, and the foot on a phone,
	 * over the dock. It stays put while the places scroll past it.
	 */
	.go-back {
		flex: none;
		padding: 8px 8px 6px;
		border-bottom: var(--edge) solid var(--border-subtle);
	}

	.go-back .dest {
		min-height: 48px;
		padding-block: 6px;
	}

	.go-back-text {
		display: grid;
		min-width: 0;
	}

	.go-back-text > * {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.go-back .swatch {
		display: inline-block;
		width: 10px;
		height: 10px;
		margin: 0 5px 0 3px;
	}

	.go-back-title {
		font-size: 0.84rem;
		font-weight: 500;
		color: var(--text-secondary);
	}

	/* ─── Appearance ─── */

	.more {
		justify-self: start;
	}

	.look-fold {
		display: none;
	}

	/*
	 * ─── A phone ───
	 * The tools are a dock that floats over the foot of the page, and what it
	 * opens comes up from it as a sheet. Left to right: the way up and where
	 * you are, as one control, and then the buttons: the site's mark (off
	 * Home), the ⓘ (on Home), writing a post, the bell, and you.
	 */
	@media (max-width: 760px) {
		/* Here the dock is what stays put while the page changes, and the strip is a part of it. */
		:global(html[data-travel]) .dock {
			view-transition-name: site-bar;
		}

		:global(html[data-travel]) .site {
			view-transition-name: none;
		}

		/* The page's tools come and go with the page, and the dock's own box does not (src/motion.css). */
		:global(html[data-travel]) .dock-strip {
			view-transition-name: dock-tools;
		}

		.dock {
			position: fixed;
			inset: auto var(--dock-gap) var(--dock-bottom) var(--dock-gap);
			z-index: 30;
			display: block;
			background: var(--bg-elevated);
			border: var(--edge) solid var(--border-strong);
			border-radius: var(--radius-dock);
			box-shadow: var(--shadow-pop);
		}

		/* The page's tools, when it has put some here: one row, over a hairline. */
		.dock-strip {
			display: flex;
			align-items: center;
			gap: 6px;
			height: var(--dock-strip);
			padding: 0 6px;
			border-bottom: 1px solid var(--border-medium);
		}

		/*
		 * Folded into the mark (dockfold.svelte.ts). The dock keeps its place
		 * and its size, and what it is drawn as, its paper, edge and shadow, is
		 * a shell behind its tools that draws in to the dock's corner once they
		 * have faded, until it is a square as tall as the dock with the mark in
		 * it. Coming out, the shell opens from that corner and the tools come
		 * in after it. Folded, the dock is inert, so a press goes through it to
		 * the page and nothing in it can be reached but the mark.
		 */
		.dock[data-fold] {
			background: none;
			border-color: transparent;
			box-shadow: none;
		}

		.dock[data-fold]::before {
			content: '';
			position: absolute;
			bottom: calc(-1 * var(--edge));
			left: calc(-1 * var(--edge));
			z-index: -1;
			width: calc(100% + 2 * var(--edge));
			height: calc(100% + 2 * var(--edge));
			background: var(--bg-elevated);
			border: var(--edge) solid var(--border-strong);
			border-radius: var(--radius-dock);
			box-shadow: var(--shadow-pop);
			transition:
				left var(--motion-panel) var(--ease-soft),
				width var(--motion-panel) var(--ease-soft),
				height var(--motion-panel) var(--ease-soft);
		}

		/* It waits for the tools to be all but gone, so none is left standing outside it. */
		.dock[data-fold='folded']::before {
			width: var(--dock-h);
			height: var(--dock-h);
			transition-timing-function: var(--ease-move);
			transition-delay: calc(var(--motion-press) / 2);
		}

		/* In the right corner, the shell's right edge is the dock's. Set by its left, so a change of corner goes across. */
		.dock[data-fold='folded'][data-side='right']::before {
			left: calc(100% + var(--edge) - var(--dock-h));
		}

		/* The tools come in once the shell is most of the way open, and go at once, before it closes. */
		.dock[data-fold] > * {
			transition:
				opacity var(--motion-quick) var(--ease-soft) var(--motion-press),
				visibility 0s;
		}

		.dock[data-fold='folded'] > * {
			opacity: 0;
			visibility: hidden;
			transition:
				opacity var(--motion-press) var(--ease-soft),
				visibility 0s linear var(--motion-press);
		}

		/*
		 * The mark alone: over the shell's square, which is all that is drawn
		 * of the dock then. It comes in as the shell arrives, and goes at once
		 * when it is pressed, as the shell opens out from under it. It is set
		 * by its left in either corner, so that it goes across with the shell
		 * when the corner is changed.
		 */
		.mark-alone {
			--logo-size: 28px;
			position: fixed;
			bottom: var(--dock-bottom);
			left: var(--dock-gap);
			z-index: 31;
			display: grid;
			place-items: center;
			width: var(--dock-h);
			height: var(--dock-h);
			padding: 0;
			color: var(--text-primary);
			background: none;
			border: 0;
			border-radius: var(--radius-dock);
			cursor: pointer;
			transition:
				opacity var(--motion-quick) var(--ease-soft) var(--motion-quick),
				visibility 0s,
				left var(--motion-panel) var(--ease-move) calc(var(--motion-press) / 2);
		}

		.mark-alone[data-side='right'] {
			left: calc(100% - var(--dock-gap) - var(--dock-h));
		}

		.mark-alone[inert] {
			opacity: 0;
			visibility: hidden;
			transition:
				opacity var(--motion-press) var(--ease-exit),
				visibility 0s linear var(--motion-press),
				left var(--motion-panel) var(--ease-move);
		}

		/* Over the page, the tab and the dot are ringed in the page's colour, not the dock's. */
		.mark-alone .count {
			top: -6px;
			right: -6px;
			border-color: var(--bg-primary);
		}

		.mark-alone .tour-dot {
			border-color: var(--bg-primary);
		}

		/* While the page changes, the mark is drawn over the dock's square, as it always is. */
		:global(html[data-travel]) .mark-alone {
			view-transition-name: dock-mark;
		}

		/* In a room, what is switched on is in the room's colour, as on its page. */
		.dock-strip[data-room] {
			--accent-soft: color-mix(in srgb, var(--room) 16%, var(--bg-elevated));
			--accent-soft-fg: var(--text-primary);
			--accent-soft-border: color-mix(in srgb, var(--room) 60%, var(--bg-elevated));
		}

		/*
		 * The buttons on the dock are --key square and --key-gap apart: small
		 * enough that the name of where you are has room beside them, and
		 * pressed over more than is drawn (below), so a finger still finds them.
		 */
		.site {
			--key: 34px;
			--key-gap: 4px;
			position: static;
			gap: 6px;
			height: calc(var(--dock-h) - 2 * var(--edge));
			padding: 0 6px;
			pointer-events: auto;
		}

		/* Here it is under the dock that the page runs on, and it always does. */
		.fade,
		.fade[data-home] {
			inset: auto 0 0;
			z-index: 29;
			display: block;
			height: calc(var(--dock-space) + 8px);
			background: linear-gradient(
				to top,
				var(--bg-primary) calc(var(--dock-space) - var(--dock-gap) - var(--dock-h) / 2),
				transparent
			);
			opacity: 1;
			transition: opacity var(--motion-panel) var(--ease-soft);
		}

		/* Folded into the mark, the dock is a square in its corner, and the page shows round it. */
		.fade[data-folded] {
			opacity: 0;
		}

		.lead {
			flex: 1;
		}

		/* The mark keeps its box, as the buttons beside it do. */
		.mark {
			--logo-size: 20px;
			width: var(--key);
			height: var(--key);
			box-shadow: none;
		}

		/* Up, and where you are: two halves of one box, as in a wide window, as tall as the buttons. */
		.way {
			flex: 0 1 auto;
			box-shadow: none;
		}

		.up,
		.place {
			height: calc(var(--key) - 2 * var(--edge));
			padding: 0 8px;
			font-size: 0.94rem;
		}

		/*
		 * The way up is its arrow alone: the dock has no room for two names,
		 * and of the two, where you are says more. Where it goes is still said
		 * to anyone who is read to.
		 */
		.up {
			flex: none;
			justify-content: center;
			width: var(--key);
			padding: 0;
			color: var(--text-primary);
		}

		.up-name {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
			white-space: nowrap;
		}

		/* Closer set than in a wide window, so a long name such as the Listening room's fits a small phone. */
		.place {
			flex: 0 1 auto;
			gap: 6px;
			padding-right: 6px;
		}

		/* The list comes up from the dock, so the arrow points up. */
		.chevron {
			rotate: 180deg;
		}

		.dock:has(~ #site-go:popover-open) .chevron {
			rotate: 0deg;
		}

		.tools {
			gap: var(--key-gap);
		}

		.tools > .btn {
			min-height: 44px;
			box-shadow: none;
		}

		.theme {
			display: none;
		}

		/* Off Home the dock has the mark and the way up as well, and no room left for it: About is under Home in the list of places. */
		.site:not([data-home]) .about {
			display: none;
		}

		/*
		 * The ⓘ, writing a post and the bell keep a button's box, so they read
		 * as things to press. Your disc is pressed as a face is, and needs no box.
		 */
		.tools > .about,
		.tools > .compose,
		.tools > .bell {
			width: var(--key);
			min-height: var(--key);
			padding: 0;
		}

		/*
		 * Each box is pressed over more than is drawn: taller, to near the
		 * dock's edges, and out to halfway across the gap on either side, so
		 * that the boxes meet and there is nowhere between them that misses.
		 */
		.mark,
		.up,
		.place,
		.tools > .about,
		.tools > .compose,
		.tools > .bell {
			position: relative;
		}

		.mark::after,
		.tools > .about::after,
		.tools > .compose::after,
		.tools > .bell::after,
		.who[data-out]::after {
			content: '';
			position: absolute;
			inset: calc((var(--key) - 46px) / 2) calc(var(--key-gap) / -2);
		}

		/* Signed out, Sign in is as tall as the boxes beside it, and pressed over as much. */
		.tools > .who[data-out] {
			position: relative;
			min-height: var(--key);
			padding: 0 12px;
		}

		/* The two halves of the way meet each other already, so they reach only up and down. */
		.up::after,
		.place::after {
			content: '';
			position: absolute;
			inset: -7px 0;
		}

		/* The tab sits on the box's corner, ringed in the dock's colour, as it does on the bell in a wide window. */
		.count {
			top: -5px;
			right: -5px;
			border-color: var(--bg-elevated);
		}

		.compose-name {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
			white-space: nowrap;
		}

		/* As wide as your disc, and pressed out to halfway across the gap before it, as the boxes are. */
		.who:has(:global(.disc)) {
			position: relative;
			width: 32px;
			padding: 0;
			background: none;
			border-color: transparent;
		}

		.who:has(:global(.disc))::after {
			content: '';
			position: absolute;
			inset: 0 0 0 calc(var(--key-gap) / -2);
		}

		.who :global(.disc) {
			--s: 32px !important;
		}

		.who .bone.disc {
			--bone-s: 32px;
		}

		.who-name {
			display: none;
		}

		.pop,
		.go {
			inset: auto var(--dock-gap) calc(var(--dock-space) + 2px) var(--dock-gap);
			width: auto;
			max-height: calc(100dvh - var(--dock-space) - var(--inset-top) - 16px);
			border-radius: var(--radius-dock);
			/* It comes up out of the dock, so it unrolls upward. */
			--rolled: inset(100% -24px -24px -24px);
		}

		.pop:not(.go, .notes) {
			overflow-y: auto;
			overscroll-behavior: contain;
		}

		/* The page behind dims as the sheet comes, and clears as it goes. */
		.pop::backdrop {
			background: var(--veil);
			opacity: 0;
			transition:
				opacity var(--motion-quick) var(--ease-soft),
				overlay var(--motion-quick) allow-discrete,
				display var(--motion-quick) allow-discrete;
		}

		.pop:popover-open::backdrop {
			opacity: 1;
		}

		@starting-style {
			.pop:popover-open::backdrop {
				opacity: 0;
			}
		}

		/* A sheet with a field in it sits at the top, where the keyboard will not cover it, and unrolls downward. */
		.pop[data-form] {
			inset: calc(var(--inset-top) + var(--dock-gap)) var(--dock-gap) auto var(--dock-gap);
			max-height: none;
			overflow: visible;
			--rolled: inset(-24px -24px 100% -24px);
		}

		.go {
			padding: 8px;
		}

		.go-head {
			display: flex;
			flex: none;
			align-items: center;
			justify-content: space-between;
			gap: 8px;
			padding: 8px 16px 0;
		}

		/* The dock has no room for the way back: here it is the foot of the list of places, over the dock. */
		.back {
			display: none;
		}

		.go-back {
			order: 1;
			padding: 6px 8px 0;
			border-top: var(--edge) solid var(--border-subtle);
			border-bottom: 0;
		}

		.go-back .dest {
			min-height: 56px;
		}

		.dest {
			min-height: 48px;
			font-size: 1.02rem;
		}

		.inner .dest {
			min-height: 44px;
		}

		.look-fold {
			display: block;
			padding-top: 12px;
			border-top: 1px solid var(--border-subtle);
		}

		.look-fold summary {
			display: flex;
			align-items: center;
			justify-content: space-between;
			gap: 12px;
			min-height: 44px;
			font-weight: 600;
			cursor: pointer;
			list-style: none;
		}

		.look-fold summary::-webkit-details-marker {
			display: none;
		}

		.look-fold summary .mono {
			font-size: calc(0.84rem * var(--mono-scale));
			font-weight: 500;
		}

		.look-body {
			display: grid;
			gap: 12px;
			padding-top: 8px;
		}
	}
</style>
