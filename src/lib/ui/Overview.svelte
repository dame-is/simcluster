<script lang="ts">
	import { untrack } from 'svelte';
	import { afterNavigate, goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { access, building, doorBuilding, locked, whoGetsIn } from '#lib/atproto/access.svelte.ts';
	import { account } from '#lib/atproto/account.svelte.ts';
	import { away } from '#lib/away/away.svelte.ts';
	import { group } from '#lib/atproto/group.svelte.ts';
	import { composer } from '#lib/bluesky/composer.svelte.ts';
	import { clock } from '#lib/data/clock.svelte.ts';
	import { nameOf, presence, type Person } from '#lib/data/presence.svelte.ts';
	import { corner } from '#lib/floor/corner.svelte.ts';
	import Minimap from '#lib/floor/Minimap.svelte';
	import { pathOf, seek } from '#lib/floor/seek.svelte.ts';
	import { reportHref } from '#lib/forge/link.ts';
	import { goingTo } from '#lib/keys/actions.ts';
	import Kbd from '#lib/keys/Kbd.svelte';
	import { capsOf, chordsOf } from '#lib/keys/keys.ts';
	import { keys } from '#lib/keys/keys.svelte.ts';
	import { ABOUT, HOME_NAME, PAGES, placeFor, SETTINGS, type Up } from '#lib/place.ts';
	import { ROOMS, roomById, subColor, subroomsOf } from '#lib/rooms.ts';
	import { settings } from '#lib/settings/settings.svelte.ts';
	import { GROUP_NAME, SITE_LINE, SITE_NAME } from '#lib/site.ts';
	import { PALETTES, theme, THEMES } from '#lib/theme.svelte.ts';
	import AccountMenu from './AccountMenu.svelte';
	import Disc from './Disc.svelte';
	import { fades } from './fades.ts';
	import { here } from './here.svelte.ts';
	import { HOME_PATH } from './HomeIcon.svelte';
	import { keyboardLift } from './keyboard.ts';
	import Lock from './Lock.svelte';
	import { thumb } from './motion.ts';
	import { overview } from './overview.svelte.ts';
	import { find, type Entry } from './overview.ts';
	import Roll from './Roll.svelte';
	import Wip from './Wip.svelte';
	import YourCard from './YourCard.svelte';
	import { dockFold } from './dockfold.svelte.ts';
	import { display } from './screen.svelte.ts';
	import { lookOf, type Stop } from './trail.ts';
	import { trail } from './trail.svelte.ts';

	/**
	 * The overview: the sheet the site's mark opens. With nothing typed it is
	 * the site at a glance; typed into, it is a list of whatever answers, from
	 * the rooms, the people and the things there are to do (./overview.ts). The
	 * keys work the list from the box at its head, and everything in it is a
	 * link or a button as well, so it can be pressed.
	 *
	 * On a phone the sheet comes up from the dock, as the dock's own sheets
	 * do, and the box is at its foot, where a thumb is. Pressed, the box
	 * brings the keyboard up over the foot of the window, so the sheet lifts
	 * itself to stand on the keys (./keyboard.ts), with what is found above
	 * the box.
	 *
	 * For a member, who is around comes with the minimap
	 * (src/lib/floor/Minimap.svelte). Taking a person goes to where they are
	 * (src/lib/floor/seek.svelte.ts).
	 *
	 * On a phone the places, the map and who is around are left out until
	 * something is typed (`glance`): the sheet the dock opens from the name of
	 * where you are has them there, so here the sheet is the box for
	 * searching, what the site is, where this tab has been, you, and how the
	 * site looks.
	 *
	 * Under that, someone signed in has their card in small
	 * (./YourCard.svelte), as the account menu has it, with the ways to post,
	 * to the group and to sign out beneath it.
	 *
	 * A phone's dock has no disc for whoever is signed in: the mark is the
	 * last of its buttons and this sheet is who they are as well (`yours`).
	 * With nothing typed it is the account menu whole (./AccountMenu.svelte):
	 * their card's band at its head, then their status, how the site looks,
	 * the pages that are theirs and signing out, and after those what the site
	 * is and where this tab has been. Until 24 December 2026 the mark and the
	 * disc were two buttons in the dock, and their two sheets both had the
	 * card, the group, signing out and how the site looks.
	 *
	 * With nothing typed, the list starts with the places this tab has been
	 * (src/lib/ui/trail.ts). The first is where going back goes, and it is lit
	 * when the sheet opens, so Ctrl+K and then Enter go back as Ctrl+J does.
	 */

	type Href = Up['href'] | typeof ABOUT.path | (typeof PAGES)[number]['path'];

	type Item = Entry & {
		id: string;
		kind: 'home' | 'room' | 'sub' | 'page' | 'person' | 'do';
		href?: Href;
		run?: () => void;
		/** Whether the sheet stays up afterwards, to try another. */
		stay?: boolean;
		color?: string;
		/** A room that is shut to this person. */
		shut?: boolean;
		/** Shut because it is still being built. */
		building?: boolean;
		here?: boolean;
		/** How many are there, and what they are doing; for a person or a room inside a room, where it is. */
		count?: number;
		doing?: string;
		person?: Person;
		/** A look that is the one being worn. */
		on?: boolean;
		/** A place this tab has been, gone back to at whatever was open there. */
		jump?: Stop;
		/** Whether it is where going back goes. */
		first?: boolean;
		glyph?:
			'post' | 'door' | 'shade' | 'palette' | 'map' | 'dock' | 'keys' | 'report' | 'code' | 'away';
	};

	/** How many people the list shows before anything is typed. */
	const SOME = 8;

	const uid = $props.id();
	let dialog = $state<HTMLDialogElement>();
	let field = $state<HTMLInputElement>();
	let query = $state('');
	/** Which thing in the list is lit, counted from the top. */
	let active = $state(0);
	/** Whether the keys moved it there, so the list scrolls to keep it in view. */
	let byKeys = false;
	let downOnVeil = false;
	let body = $state<HTMLElement>();
	let where = $state<HTMLElement>();

	const place = $derived(here());
	const now = $derived(access());
	const people = $derived(presence.people);
	const groupName = $derived(group.face?.displayName ?? GROUP_NAME);
	/** The keys that open the overview from anywhere, if any are on. */
	const opener = $derived(keys.liveOf('overview'));

	const places = $derived.by((): Item[] => {
		const list: Item[] = [
			{
				id: 'home',
				kind: 'home',
				label: HOME_NAME,
				words: 'rooms everything start front',
				href: '/',
				here: !place.up,
				count: people.length
			},
			{
				id: ABOUT.path,
				kind: 'page',
				label: ABOUT.name,
				words: 'what is the simcluster help how it works info information',
				href: ABOUT.path,
				here: page.url.pathname.startsWith(ABOUT.path)
			},
			{
				id: SETTINGS.path,
				kind: 'page',
				label: SETTINGS.name,
				words: 'preferences options choices',
				href: SETTINGS.path,
				here: page.url.pathname.startsWith(SETTINGS.path)
			}
		];
		for (const room of ROOMS) {
			list.push({
				id: room.id,
				kind: 'room',
				label: room.name,
				words: `${room.id} ${room.doing} ${room.blurb}`,
				href: room.path,
				color: room.color,
				shut: locked(room),
				building: building(room),
				here: place.room?.id === room.id && !place.sub,
				count: people.filter((p) => p.place === room.id).length,
				doing: room.doing
			});
			for (const sub of subroomsOf(room.id)) {
				list.push({
					id: sub.id,
					kind: 'sub',
					label: sub.name,
					words: `${room.name} ${sub.blurb}`,
					href: sub.path,
					color: subColor(sub),
					building: doorBuilding(sub),
					here: place.sub?.id === sub.id,
					doing: `in ${room.name}`
				});
			}
		}
		const words: Record<string, string> = {
			'/notifications': 'announcements bell alerts inbox replies mentions'
		};
		for (const p of PAGES) {
			list.push({
				id: p.path,
				kind: 'page',
				label: p.name,
				words: words[p.path],
				href: p.path,
				here: page.url.pathname.startsWith(p.path)
			});
		}
		return list;
	});

	/** The places this tab has been, newest first, as kinds of place the list knows how to draw. */
	const recent = $derived(
		trail.recent(4).map((stop, i): Item => {
			const at = placeFor(stop.at);
			const look = lookOf(stop.at);
			return {
				id: `back:${stop.at}`,
				kind: at.sub ? 'sub' : at.room ? 'room' : at.up ? 'page' : 'home',
				label: look.name,
				words: stop.title,
				color: look.color,
				doing: stop.title,
				jump: stop,
				first: i === 0
			};
		})
	);

	/** Everyone who is around but you, each a way to where they are. */
	const around = $derived(
		people
			.filter((p) => !p.you)
			.map((p): Item => {
				const room = roomById(p.place);
				return {
					id: p.key,
					kind: 'person',
					label: nameOf(p),
					words: `around go to find join where is with ${room ? room.name : 'between rooms home'}`,
					href: pathOf(p.place),
					color: room?.color,
					doing: room ? `in ${room.name}` : 'between rooms',
					person: p
				};
			})
	);

	const things = $derived.by((): Item[] => {
		const list: Item[] = [];
		// Back after a while away: what happened meanwhile, however it was offered, unless it is off (src/lib/away).
		if (now.kind === 'member' && away.way !== 'off' && away.at(clock.now)) {
			list.push({
				id: 'away',
				kind: 'do',
				label: 'What happened while you were away',
				words: 'since you were gone last here missed catch up summary recap back welcome news',
				glyph: 'away',
				run: () => away.show()
			});
		}
		if (account.status === 'in') {
			list.push({
				id: 'post',
				kind: 'do',
				label: 'Post to Bluesky',
				words: 'write compose new',
				glyph: 'post',
				run: () => composer.show()
			});
		}
		if (account.status === 'out') {
			list.push({
				id: 'sign-in',
				kind: 'do',
				label: 'Sign in',
				words: 'log in account handle bluesky atmosphere join',
				glyph: 'door',
				run: signIn
			});
		}
		if (account.status === 'in') {
			list.push({
				id: 'sign-out',
				kind: 'do',
				label: 'Sign out',
				words: 'log out account leave',
				glyph: 'door',
				run: () => void account.signOut()
			});
		}
		for (const t of THEMES) {
			list.push({
				id: `shade-${t.id}`,
				kind: 'do',
				label: `Appearance: ${t.name}`,
				words: `theme look shade ${t.id === 'dark' ? 'night' : t.id === 'light' ? 'day' : 'auto automatic light dark'}`,
				glyph: 'shade',
				on: theme.choice === t.id,
				stay: true,
				run: () => settings.set({ theme: t.id })
			});
		}
		for (const p of PALETTES) {
			list.push({
				id: `palette-${p.id}`,
				kind: 'do',
				label: `Palette: ${p.name}`,
				words: `appearance theme look colours colors ${p.about}`,
				glyph: 'palette',
				on: theme.palette === p.id,
				stay: true,
				run: () => settings.set({ palette: p.id })
			});
		}
		list.push({
			id: 'shortcuts',
			kind: 'do',
			label: 'Keyboard shortcuts',
			words: 'keys keyboard hotkeys help cheat sheet',
			glyph: 'keys',
			run: () => keys.showSheet()
		});
		// Saying something is wrong, or asking for something: the Tangled room's form, told which page this is.
		const from = page.url.pathname;
		list.push({
			id: 'report',
			kind: 'do',
			label: 'Report a problem or suggest something',
			words: 'bug broken wrong error issue idea request feature feedback fix forge contribute help',
			glyph: 'report',
			run: () => void goto(reportHref(from))
		});
		// The Tangled room again, by what is in it, for whoever looks for that and not the name.
		list.push({
			id: 'code',
			kind: 'do',
			label: 'The site’s code',
			words: 'source repository repo git github tangled forge contribute open',
			glyph: 'code',
			run: () => void goto(resolve('/tangled'))
		});
		// The minimap in the corner is a member's, and a wide window's: a phone has no corner for it.
		if (now.kind === 'member' && !display.phone) {
			const shown = corner.mode !== 'off';
			list.push({
				id: 'minimap',
				kind: 'do',
				label: shown ? 'Hide the minimap in the corner' : 'Show the minimap in the corner',
				words: 'map corner who where around people everyone widget',
				glyph: 'map',
				stay: true,
				run: () => corner.set(shown ? 'off' : 'open')
			});
		}
		// Folding the dock into the mark is a phone's: a wide window has no dock (src/lib/ui/dockfold.svelte.ts).
		if (display.phone) {
			const folded = dockFold.mode === 'folded';
			list.push({
				id: 'dock',
				kind: 'do',
				label: folded ? 'Keep the dock whole' : 'Fold the dock into the mark',
				words: 'dock bar toolbar navigation bottom fold collapse hide shrink logo mark tools thumb',
				glyph: 'dock',
				stay: true,
				run: () => dockFold.set(folded ? 'full' : 'folded')
			});
			if (folded) {
				const across = dockFold.side === 'left' ? 'right' : 'left';
				list.push({
					id: 'dock-side',
					kind: 'do',
					label: `Fold the dock into the ${across} corner`,
					words: 'dock corner side left right hand thumb mark logo move',
					glyph: 'dock',
					stay: true,
					run: () => dockFold.setSide(across)
				});
			}
		}
		return list;
	});

	const searching = $derived(query.trim() !== '');
	/**
	 * Whether the sheet is the site at a glance before anything is typed: every
	 * place, the minimap and who is around. A phone's is not. Its dock opens a
	 * sheet of its own with the map, who is around and the places in it
	 * (src/lib/floor/Whereabouts.svelte, in ./Header.svelte), and the two
	 * sheets, a button apart in the dock, said the same things. There this
	 * one is for searching: typed into, it finds a place or a person as it
	 * does anywhere.
	 */
	const glance = $derived(!display.phone);
	/** Whether the sheet is who you are as well: a phone's, for whoever is signed in. */
	const yours = $derived(display.phone && account.status === 'in');
	// Left out once something is typed, so that a room's name finds the room and not what
	// was open in it last.
	const found = $derived(
		searching
			? {
					recent: [] as Item[],
					places: find(places, query),
					people: find(around, query),
					things: find(things, query)
				}
			: {
					recent,
					places: glance ? places : [],
					people: glance ? around.slice(0, SOME) : [],
					things: []
				}
	);
	/** Everything in the list, in the order it is shown. */
	const options = $derived([...found.recent, ...found.places, ...found.people, ...found.things]);
	const placeOf = $derived(new Map(options.map((item, i) => [item.id, i])));
	const lit = $derived(Math.min(active, Math.max(0, options.length - 1)));
	const litPerson = $derived(options[lit]?.person?.key ?? null);

	/** The shortcut for something in the list, whose keys are named beside it. */
	function shortcutOf(item: Item): string | undefined {
		if (item.href && item.kind !== 'person') return goingTo(item.href)?.id;
		if (item.id === 'post' || item.id === 'minimap' || item.id === 'shortcuts') return item.id;
		return undefined;
	}

	/** Go where something in the list goes: to a person, that is where they are, and they are looked for there. */
	function went(item: Item) {
		if (item.person) seek.find(item.person.did);
		close();
	}

	/* ── Open and shut ── */

	$effect(() => {
		if (!dialog) return;
		if (overview.open && !dialog.open) {
			query = '';
			active = 0;
			dialog.showModal();
			// A phone's keyboard stays down until the box is pressed: the sheet is first of all something to read.
			if (!display.phone) field?.focus();
		} else if (!overview.open && dialog.open) {
			dialog.close();
		}
	});

	const close = () => overview.hide();
	afterNavigate(close);

	// Signing out from the rows under your card puts the sheet away, as the button for it in a wide window does.
	let signedIn = untrack(() => account.status === 'in');
	$effect(() => {
		const still = account.status === 'in';
		if (signedIn && !still) untrack(close);
		signedIn = still;
	});

	/* ── A phone's keyboard ── */

	/**
	 * How much of the window's foot the keyboard covers while the sheet is
	 * open on a phone, and how tall the part still in sight is: 0 for both
	 * while no keyboard is up. The box is at the sheet's foot there, so the
	 * sheet stands this far up the window, and is no taller than what is left.
	 * They are read as the sheet opens and each time the browser says the
	 * part in sight has changed. Shut, the sheet keeps the last of them, so
	 * it goes from where it stood while the keyboard is still on its way down.
	 */
	let under = $state(0);
	let sight = $state(0);

	$effect(() => {
		if (!overview.open || !display.phone) return;
		const view = window.visualViewport;
		if (!view) return;
		const read = () => {
			const lift = keyboardLift(window.innerHeight, view);
			under = lift?.keys ?? 0;
			sight = lift?.seen ?? 0;
		};
		read();
		// An iPhone slides the part in sight down the window as well as shortening it.
		view.addEventListener('resize', read);
		view.addEventListener('scroll', read);
		return () => {
			view.removeEventListener('resize', read);
			view.removeEventListener('scroll', read);
		};
	});

	function then(run: () => void) {
		close();
		run();
	}

	/** Where the page already holds the box for signing in, go to it; otherwise open the one the site's tools hold. */
	function signIn() {
		const form = document.querySelector<HTMLElement>('main [data-signin]');
		if (form?.getClientRects().length) {
			form.scrollIntoView({ block: 'center' });
			form.querySelector<HTMLElement>('input, .go')?.focus({ preventScroll: true });
		} else {
			document.getElementById('site-who')?.showPopover();
		}
	}

	function take(item: Item) {
		if (!item.run) return;
		if (item.stay) item.run();
		else then(item.run);
	}

	function onkeys(event: KeyboardEvent) {
		if (event.isComposing) return;
		const last = options.length - 1;
		if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			event.preventDefault();
			if (last < 0) return;
			const step = event.key === 'ArrowDown' ? 1 : -1;
			active = (lit + step + options.length) % options.length;
			byKeys = true;
		} else if (event.key === 'Enter') {
			event.preventDefault();
			document.getElementById(`${uid}-o${lit}`)?.click();
		}
	}

	// Lit by the keys, a thing that is out of sight is brought into it.
	$effect(() => {
		const at = lit;
		if (!byKeys) return;
		byKeys = false;
		const row = document.getElementById(`${uid}-o${at}`);
		row?.scrollIntoView({ block: 'nearest' });
		// A person lit by the keys is lit on the map too, so the map comes into view with
		// them when both fit at once.
		if (!row || !options[at]?.person || !where || !body) return;
		const span = row.getBoundingClientRect().bottom - where.getBoundingClientRect().top;
		if (span <= body.clientHeight) where.scrollIntoView({ block: 'nearest' });
	});
</script>

{#snippet glyph(item: Item)}
	<span class="mark" style:--room={item.color}>
		{#if item.person}
			<Disc person={item.person} size={24} />
		{:else if item.kind === 'room'}
			<i class="swatch" aria-hidden="true"></i>
		{:else if item.kind === 'sub'}
			<i class="swatch dot" aria-hidden="true"></i>
		{:else}
			<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
				{#if item.kind === 'home'}
					<path
						d={HOME_PATH}
						fill="none"
						stroke="currentColor"
						stroke-width="1.5"
						stroke-linecap="round"
						stroke-linejoin="round"
					/>
				{:else if (item.jump?.at ?? item.id) === '/notifications'}
					<path
						d="M4 11.5V7a4 4 0 0 1 8 0v4.5l1 1.2H3zM6.5 14a1.6 1.6 0 0 0 3 0"
						fill="none"
						stroke="currentColor"
						stroke-width="1.5"
						stroke-linejoin="round"
					/>
				{:else if (item.jump?.at ?? item.id) === '/settings'}
					<!-- Two sliders, so that the circled i stays About's alone. -->
					<path
						d="M2.5 4.5h6m4 0h1M2.5 11.5h1m4 0h6"
						fill="none"
						stroke="currentColor"
						stroke-width="1.5"
						stroke-linecap="round"
					/>
					<circle cx="10.5" cy="4.5" r="2" fill="none" stroke="currentColor" stroke-width="1.5" />
					<circle cx="5.5" cy="11.5" r="2" fill="none" stroke="currentColor" stroke-width="1.5" />
				{:else if (item.jump?.at ?? item.id) === ABOUT.path}
					<circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="1.5" />
					<path
						d="M8 7.2v4M8 4.6v.2"
						fill="none"
						stroke="currentColor"
						stroke-width="1.7"
						stroke-linecap="round"
					/>
				{:else if item.kind === 'page'}
					<path
						d="M4 2.5h5L12.5 6v7.5H4zM9 2.5V6h3.5"
						fill="none"
						stroke="currentColor"
						stroke-width="1.5"
						stroke-linejoin="round"
					/>
				{:else if item.glyph === 'post'}
					<path
						d="M10.5 2.5 13.5 5.5 6 13H3v-3zM9 4l3 3"
						fill="none"
						stroke="currentColor"
						stroke-width="1.5"
						stroke-linejoin="round"
					/>
				{:else if item.glyph === 'door'}
					<path
						d="M9.5 2.75h3.75v10.5H9.5M2.5 8h7M7 5.25 9.75 8 7 10.75"
						fill="none"
						stroke="currentColor"
						stroke-width="1.5"
						stroke-linejoin="round"
					/>
				{:else if item.glyph === 'shade'}
					<circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="1.5" />
					<path d="M8 2a6 6 0 0 1 0 12z" fill="currentColor" />
				{:else if item.glyph === 'keys'}
					<!-- A key seen from above, with a bar for what is written on it. -->
					<rect
						x="2.75"
						y="3.75"
						width="10.5"
						height="8.5"
						rx="1.5"
						fill="none"
						stroke="currentColor"
						stroke-width="1.5"
					/>
					<path
						d="M5.5 10h5"
						fill="none"
						stroke="currentColor"
						stroke-width="1.5"
						stroke-linecap="round"
					/>
				{:else if item.glyph === 'report'}
					<path
						d="M3 3.5h10v7H7.5L4.5 13v-2.5H3z"
						fill="none"
						stroke="currentColor"
						stroke-width="1.5"
						stroke-linejoin="round"
					/>
				{:else if item.glyph === 'code'}
					<path
						d="M5.5 4 1.5 8l4 4M10.5 4l4 4-4 4"
						fill="none"
						stroke="currentColor"
						stroke-width="1.5"
						stroke-linejoin="round"
					/>
				{:else if item.glyph === 'dock'}
					<!-- A screen with the dock along its foot. -->
					<rect
						x="2.75"
						y="2.75"
						width="10.5"
						height="10.5"
						rx="1.5"
						fill="none"
						stroke="currentColor"
						stroke-width="1.5"
					/>
					<path
						d="M5 10.25h6"
						fill="none"
						stroke="currentColor"
						stroke-width="2"
						stroke-linecap="round"
					/>
				{:else if item.glyph === 'away'}
					<!-- A clock, with the way round it going back. -->
					<path
						d="M2.6 8.8A5.5 5.5 0 1 0 4.1 4.1M2.25 2.25v2.6h2.6M8 5v3.25l2.25 1.4"
						fill="none"
						stroke="currentColor"
						stroke-width="1.5"
						stroke-linecap="round"
						stroke-linejoin="round"
					/>
				{:else if item.glyph === 'map'}
					<!-- A corner of the screen with the floor in it, and someone on the floor. -->
					<path
						d="M2.75 2.75h10.5v10.5H2.75zM7.25 7.25h6M7.25 7.25v6"
						fill="none"
						stroke="currentColor"
						stroke-width="1.5"
						stroke-linejoin="round"
					/>
					<circle cx="10.25" cy="10.25" r="1.25" fill="currentColor" />
				{:else}
					<path
						d="M3 2.75h2.5v10.5H3zM6.75 2.75h2.5v10.5h-2.5zM10.5 2.75H13v10.5h-2.5z"
						fill="none"
						stroke="currentColor"
						stroke-width="1.5"
						stroke-linejoin="round"
					/>
				{/if}
			</svg>
		{/if}
	</span>
{/snippet}

{#snippet note(item: Item)}
	{#if item.jump}
		<!-- A place this tab has been says nothing more; the first has its keys, drawn by the row. -->
	{:else if item.here}
		<span class="pill">here</span>
	{:else if item.building}
		<span class="note" title="Under construction"><Wip size={12} /></span>
		<span class="sr-only">(under construction)</span>
	{:else if item.shut}
		<span class="note" title="Members only"><Lock size={12} /></span>
		<span class="sr-only">(members only)</span>
	{:else if item.kind === 'home' && now.kind === 'member' && !presence.known}
		<span class="note mono"><span>Looking around…</span></span>
	{:else if item.kind === 'home' && item.count}
		<span class="note mono"><span><Roll value={item.count} /> around</span></span>
	{:else if item.kind === 'room' && item.count}
		<span class="note mono"><span><Roll value={item.count} /> {item.doing}</span></span>
	{:else if item.kind === 'person' || (item.kind === 'sub' && searching)}
		<!-- A room inside a room hangs under its room in the list; found by itself, it says which room that is. -->
		<span class="note mono">{item.doing}</span>
	{:else if item.on}
		<span class="note mono">on</span>
	{/if}
{/snippet}

{#snippet row(item: Item)}
	{const i = $derived(placeOf.get(item.id) ?? -1)}
	{#if item.jump}
		{const stop = $derived(item.jump)}
		<a
			id="{uid}-o{i}"
			class="opt"
			role="option"
			aria-selected={i === lit}
			aria-keyshortcuts={item.first ? keys.ariaFor('back') : undefined}
			tabindex="-1"
			href={stop.href}
			onclick={(event) => {
				trail.press(event, stop);
				went(item);
			}}
			onpointermove={() => (active = i)}
		>
			{@render glyph(item)}
			<span class="opt-name">
				{item.label}{#if stop.title}<span class="opt-title">{stop.title}</span>{/if}
			</span>
			{@render note(item)}
			<Kbd id={item.first ? 'back' : undefined} quiet />
		</a>
	{:else if item.href}
		<a
			id="{uid}-o{i}"
			class="opt"
			data-inner={item.kind === 'sub' && !searching ? '' : undefined}
			role="option"
			aria-selected={i === lit}
			aria-current={item.here ? 'page' : undefined}
			tabindex="-1"
			href={resolve(item.href)}
			onclick={() => went(item)}
			onpointermove={() => (active = i)}
		>
			{@render glyph(item)}
			<span class="opt-name">{item.label}</span>
			{@render note(item)}
			<Kbd id={shortcutOf(item)} quiet />
		</a>
	{:else}
		<button
			id="{uid}-o{i}"
			class="opt"
			type="button"
			role="option"
			aria-selected={i === lit}
			tabindex="-1"
			onclick={() => take(item)}
			onpointermove={() => (active = i)}
		>
			{@render glyph(item)}
			<span class="opt-name">{item.label}</span>
			{@render note(item)}
			<Kbd id={shortcutOf(item)} quiet />
		</button>
	{/if}
{/snippet}

<!-- What the site is, in its own words, and the way to the page that says more. -->
{#snippet about()}
	<header class="about">
		<p class="display name">{SITE_NAME}</p>
		<p class="line">
			{SITE_LINE}
			<a href={resolve('/about')} onclick={close}>What is the simcluster?</a>
		</p>
		{#if !place.up}
			<p class="small muted">
				Drag to move around, scroll or pinch to zoom. Pick a room to see who is in it, and pick it
				again to go in.
			</p>
		{/if}
	</header>
{/snippet}

<!-- The places this tab has been. -->
{#snippet backTo()}
	{#if found.recent.length}
		<div class="group" role="group" aria-labelledby="{uid}-back">
			<h3 id="{uid}-back">Back to</h3>
			{#each found.recent as item (item.id)}
				{@render row(item)}
			{/each}
		</div>
	{/if}
{/snippet}

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog
	class="overview drop"
	aria-label="Search and overview"
	data-keys={under ? '' : undefined}
	style:--keys={under ? `${under}px` : undefined}
	style:--seen={under ? `${sight}px` : undefined}
	bind:this={dialog}
	onclose={close}
	onpointerdown={(event) => (downOnVeil = event.target === event.currentTarget)}
	onclick={(event) => {
		// A press that began and ended on the veil round the sheet.
		if (downOnVeil && event.target === event.currentTarget) close();
	}}
>
	<!-- The box: at the head of the sheet in a wide window, and at its foot on a phone. -->
	<div class="box">
		<!-- First in the sheet, so that opening it on a phone does not bring the keyboard up; drawn at the far end. -->
		<button class="btn shut" data-kind="quiet" data-size="small" type="button" onclick={close}>
			<span class="mono shut-key" aria-hidden="true">esc</span>
			<svg class="shut-x" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
				<path d="m4 4 8 8m0-8-8 8" fill="none" stroke="currentColor" stroke-width="1.6" />
			</svg>
			<span class="sr-only">Close</span>
		</button>
		<!-- On a phone the lens and the field are drawn in a box of their own, with the cross outside it. -->
		<div class="query">
			<svg class="lens" viewBox="0 0 16 16" width="18" height="18" aria-hidden="true">
				<circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" stroke-width="1.6" />
				<path
					d="m10.5 10.5 3.25 3.25"
					fill="none"
					stroke="currentColor"
					stroke-width="1.6"
					stroke-linecap="round"
				/>
			</svg>
			<input
				class="ask"
				type="text"
				role="combobox"
				aria-expanded="true"
				aria-controls="{uid}-list"
				aria-activedescendant={options.length ? `${uid}-o${lit}` : undefined}
				aria-autocomplete="list"
				aria-label="Search the rooms, who is around, and things to do"
				placeholder={display.phone
					? 'Search rooms and people'
					: 'Go to a room, find someone, change the look'}
				autocomplete="off"
				autocapitalize="off"
				spellcheck="false"
				enterkeyhint="go"
				bind:this={field}
				bind:value={query}
				oninput={() => (active = 0)}
				onkeydown={onkeys}
			/>
		</div>
	</div>

	{#if yours && !searching}
		<!-- A phone's, signed in: who you are, whole, then what the site is and where this tab has been. -->
		<AccountMenu open={overview.open} onpick={close}>
			{@render about()}
			<div id="{uid}-list" class="list" role="listbox" aria-label="Places this tab has been">
				{@render backTo()}
			</div>
		</AccountMenu>
	{:else}
		{@render whole()}
	{/if}

	<footer class="keys mono">
		<span aria-hidden="true"><kbd>↑</kbd><kbd>↓</kbd> move</span>
		<span aria-hidden="true"><kbd>↵</kbd> go</span>
		<span aria-hidden="true"><kbd>esc</kbd> close</span>
		{#if opener}
			<span class="anywhere" aria-hidden="true">
				{#each chordsOf(opener) as chord, i (i)}
					{#each capsOf(chord, keys.platform) as cap, j (j)}<kbd>{cap}</kbd>{/each}
				{/each}
				opens this anywhere
			</span>
		{/if}
		<button
			class="all"
			data-alone={opener ? undefined : ''}
			type="button"
			onclick={() => then(() => keys.showSheet())}
		>
			All shortcuts
		</button>
	</footer>
</dialog>

<!-- The sheet's own list: the site at a glance with nothing typed, and whatever answers what is. -->
{#snippet whole()}
	<div class="body" data-searching={searching ? '' : undefined} bind:this={body} {@attach fades}>
		{#if !searching}{@render about()}{/if}

		<!-- Not in the list: the keys move through the people under it, and light them on it. -->
		{#if !searching && glance && now.kind === 'member'}
			<section class="where" aria-labelledby="{uid}-around" bind:this={where}>
				<h3 id="{uid}-around">Around now</h3>
				<Minimap {people} here={presence.place} lit={litPerson} onjump={close} />
			</section>
		{/if}

		<div id="{uid}-list" class="list" role="listbox" aria-label="Places, people and things to do">
			<!-- The places this tab has been, over everywhere there is to go: one column. -->
			{#if found.places.length || found.recent.length}
				<div class="go">
					{@render backTo()}
					{#if found.places.length}
						<div class="group" role="group" aria-labelledby="{uid}-go">
							<h3 id="{uid}-go">Go to</h3>
							{#each found.places as item (item.id)}
								{@render row(item)}
							{/each}
						</div>
					{/if}
				</div>
			{/if}
			{#if (!searching && glance) || found.people.length}
				<div class="group around" role="group" aria-labelledby="{uid}-around">
					<!-- Over the minimap, when it is drawn. -->
					{#if searching || now.kind !== 'member'}<h3 id="{uid}-around">Around now</h3>{/if}
					{#if now.kind !== 'member'}
						<p class="small muted">Who is around shows only to members.</p>
					{:else if !around.length}
						<p class="small muted">Nobody else is around right now.</p>
					{:else}
						{#each found.people as item (item.id)}
							{@render row(item)}
						{/each}
						{#if !searching && around.length > SOME}
							<p class="small muted more">
								And {around.length - SOME} more. Type a name to find someone.
							</p>
						{/if}
					{/if}
				</div>
			{/if}
			{#if found.things.length}
				<div class="group" role="group" aria-labelledby="{uid}-do">
					<h3 id="{uid}-do">Do</h3>
					{#each found.things as item (item.id)}
						{@render row(item)}
					{/each}
				</div>
			{/if}
			{#if searching && !options.length}
				<p class="none">Nothing here answers to “{query.trim()}”.</p>
			{/if}
		</div>

		{#if !searching}
			<section class="you" aria-labelledby="{uid}-you">
				<h3 id="{uid}-you">You</h3>
				{#if account.status === 'in'}
					<YourCard open={overview.open} small onpick={close} />
					<div class="acts">
						<button
							class="btn"
							data-size="small"
							type="button"
							onclick={() => then(() => composer.show())}
						>
							Post
						</button>
						<a class="btn" data-size="small" href={resolve('/group')} onclick={close}>
							{now.kind !== 'outsider'
								? 'The group'
								: group.invites.length
									? 'See your invitation'
									: 'How to join'}
						</a>
						<button
							class="btn"
							data-size="small"
							type="button"
							disabled={account.busy}
							onclick={() => then(() => void account.signOut())}
						>
							Sign out
						</button>
					</div>
				{:else if account.status === 'starting'}
					<p class="small muted">Checking whether you are signed in…</p>
				{:else}
					<p class="small">
						Sign in with your Bluesky or Atmosphere handle to come into the simcluster.
					</p>
					<p class="small muted">{whoGetsIn(groupName)}</p>
					<div class="acts">
						<button
							class="btn"
							data-kind="primary"
							data-size="small"
							type="button"
							onclick={() => then(signIn)}
						>
							Sign in
						</button>
					</div>
				{/if}
			</section>

			<section class="look" aria-labelledby="{uid}-look">
				<h3 id="{uid}-look">Appearance</h3>
				<div class="shades switch" role="group" aria-label="Light or dark" {@attach thumb}>
					{#each THEMES as t (t.id)}
						<button
							class="btn"
							data-size="small"
							type="button"
							aria-pressed={theme.choice === t.id}
							onclick={() => settings.set({ theme: t.id })}
						>
							{t.name}
						</button>
					{/each}
				</div>
				<ul class="palettes" aria-label="Palette">
					{#each PALETTES as p (p.id)}
						<li>
							<button
								class="palette"
								type="button"
								title={p.about}
								aria-pressed={theme.palette === p.id}
								onclick={() => settings.set({ palette: p.id })}
							>
								<!-- The chips wear the palette they stand for, whatever the page is wearing. -->
								<span class="chips" data-palette={p.id} data-theme={theme.shade} aria-hidden="true">
									<i style:background="var(--data-1)"></i>
									<i style:background="var(--data-2)"></i>
									<i style:background="var(--data-3)"></i>
									<i style:background="var(--data-4)"></i>
								</span>
								<span class="palette-name">{p.name}</span>
							</button>
						</li>
					{/each}
				</ul>
			</section>
		{/if}
	</div>
{/snippet}

<style>
	.overview {
		width: min(760px, calc(100vw - 32px));
		max-width: none;
		max-height: min(720px, calc(100dvh - 2 * 8dvh));
		margin: 8dvh auto auto;
		padding: 0;
		overflow: hidden;
		color: var(--text-primary);
		background: var(--bg-elevated);
		border: var(--edge) solid var(--border-strong);
		border-radius: var(--radius-card);
		box-shadow: var(--shadow-pop);
	}

	/* Open, it is a column: the box, what scrolls under it, and the keys at its foot. */
	.overview[open] {
		display: flex;
		flex-direction: column;
	}

	.overview::backdrop {
		background: var(--veil);
	}

	/* ─── The box ─── */

	.box {
		display: flex;
		flex: none;
		align-items: center;
		gap: 10px;
		padding: 0 10px 0 16px;
		border-bottom: 1px solid var(--border-medium);
	}

	/* The lens and the field stand in the box's own row, except on a phone. */
	.query {
		display: contents;
	}

	.lens {
		flex: none;
		color: var(--text-tertiary);
	}

	.ask {
		flex: 1;
		min-width: 0;
		height: 56px;
		padding: 0;
		font-size: 1.06rem;
		background: none;
		border: 0;
		outline: none;
	}

	.ask::placeholder {
		color: var(--text-faint);
	}

	.shut {
		order: 1;
		flex: none;
		padding: 0 8px;
		color: var(--text-tertiary);
	}

	.shut-key {
		font-size: calc(0.82rem * var(--mono-scale));
		font-weight: 500;
	}

	.shut-x {
		display: none;
	}

	/* ─── What is under it ─── */

	/*
	 * Two columns under the lines about the site. The last row takes whatever
	 * height the places have over the rest, so those stand together at the top
	 * of their column.
	 */
	.body {
		display: grid;
		grid-template-columns: minmax(0, 11fr) minmax(0, 10fr);
		grid-template-rows: auto auto auto auto 1fr;
		align-content: start;
		gap: 4px 24px;
		min-height: 0;
		padding: 16px 16px 18px;
		overflow-y: auto;
		overscroll-behavior: contain;
	}

	/* Something typed: one list, the width of the sheet. */
	.body[data-searching] {
		grid-template-columns: minmax(0, 1fr);
		grid-template-rows: none;
		padding-top: 8px;
	}

	.about {
		grid-column: 1 / -1;
		display: grid;
		gap: 4px;
		padding: 0 8px 14px;
	}

	.name {
		font-size: 1.5rem;
		line-height: 1.1;
	}

	.line {
		color: var(--text-secondary);
	}

	/*
	 * The list is one thing to the keys and two to the eye: its groups are laid
	 * out by the body, in both columns, between the two things that are not in
	 * the list.
	 */
	.list {
		display: contents;
	}

	.group {
		display: grid;
		align-content: start;
		gap: 1px;
		min-width: 0;
	}

	.go {
		display: grid;
		grid-column: 1;
		grid-row: 2 / span 4;
		align-content: start;
		gap: 14px;
		min-width: 0;
	}

	.where,
	.you,
	.around,
	.look {
		grid-column: 2;
	}

	/* The minimap, under the heading the people under it share. */
	.where {
		display: grid;
		padding: 0 8px 4px;
	}

	.where h3 {
		margin: 0 0 6px;
	}

	.body[data-searching] .group,
	.body[data-searching] .go {
		grid-column: 1;
		grid-row: auto;
	}

	h3 {
		margin: 10px 8px 4px;
	}

	.go h3,
	.body:not([data-searching]) .around h3 {
		margin-top: 0;
	}

	.group > p {
		margin: 0 8px;
	}

	.more {
		padding-top: 4px;
	}

	.none {
		grid-column: 1 / -1;
		padding: 20px 8px;
		color: var(--text-tertiary);
	}

	/* ─── One thing in the list ─── */

	/* The mark and the name, then whatever is said about it, and its keys. */
	.opt {
		display: grid;
		grid-auto-flow: column;
		grid-template-columns: 26px minmax(0, 1fr);
		grid-auto-columns: auto;
		align-items: center;
		gap: 8px;
		width: 100%;
		min-height: 36px;
		padding: 0 10px 0 8px;
		font-weight: 600;
		text-align: left;
		color: var(--text-primary);
		text-decoration: none;
		background: none;
		border: var(--edge) solid transparent;
		border-radius: var(--radius-control);
		cursor: pointer;
	}

	/* The one the keys would take, or the pointer is over. */
	.opt[aria-selected='true'] {
		background: var(--accent-soft);
		border-color: var(--accent-soft-border);
	}

	.opt[data-inner] {
		min-height: 32px;
		margin-left: 20px;
		width: calc(100% - 20px);
		font-weight: 550;
	}

	.opt-name {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	/* What was open in a place this tab has been: a thread's title, say. */
	.opt-title {
		margin-left: 10px;
		font-weight: 500;
		color: var(--text-secondary);
	}

	.mark {
		display: grid;
		justify-items: center;
		color: var(--text-secondary);
	}

	.swatch {
		width: 12px;
		height: 12px;
		background: var(--room);
		border-radius: min(3px, var(--radius-control));
	}

	.swatch.dot {
		width: 9px;
		height: 9px;
		border-radius: 50%;
	}

	.note {
		display: inline-flex;
		font-size: calc(0.82rem * var(--mono-scale));
		font-weight: 500;
		color: var(--text-tertiary);
	}

	/* ─── You, and the look ─── */

	.you,
	.look {
		display: grid;
		align-content: start;
		gap: 8px;
		min-width: 0;
		padding: 0 8px;
	}

	.you h3,
	.look h3 {
		margin-inline: 0;
		margin-bottom: 0;
	}

	.look {
		padding-top: 2px;
	}

	/* Your card in small (./YourCard.svelte), closer set than in the account menu: the column is narrow. */
	.you {
		--you-inset: 12px;
		--you-band: 36px;
	}

	.acts {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}

	.shades {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 4px;
	}

	.palettes {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 4px;
	}

	.palette {
		display: flex;
		align-items: center;
		gap: 8px;
		width: 100%;
		min-height: 36px;
		padding: 0 8px 0 5px;
		text-align: left;
		background: none;
		border: var(--edge) solid var(--border-medium);
		border-radius: var(--radius-control);
		cursor: pointer;
	}

	@media (hover: hover) {
		.palette:hover {
			background: var(--bg-secondary);
		}
	}

	.palette[aria-pressed='true'] {
		background: var(--accent-soft);
		border-color: var(--accent-soft-border);
	}

	.chips {
		display: flex;
		flex: none;
		gap: 2px;
		padding: 3px;
		background: var(--bg-primary);
		border: 1px solid var(--border-strong);
		border-radius: var(--radius-control);
	}

	.chips i {
		width: 6px;
		height: 16px;
		border-radius: 1px;
	}

	.palette-name {
		min-width: 0;
		font-size: 0.86rem;
		font-weight: 600;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	/* ─── The keys ─── */

	.keys {
		display: flex;
		flex: none;
		flex-wrap: wrap;
		gap: 4px 18px;
		padding: 9px 24px;
		font-size: calc(0.8rem * var(--mono-scale));
		font-weight: 500;
		color: var(--text-tertiary);
		background: var(--bg-secondary);
		border-top: 1px solid var(--border-medium);
	}

	.keys span {
		display: inline-flex;
		align-items: center;
		gap: 4px;
	}

	.anywhere,
	.all[data-alone] {
		margin-left: auto;
	}

	/* A browser gives a button spacing of its own, so the mono's is taken from around it. */
	.all {
		padding: 0;
		font: inherit;
		letter-spacing: inherit;
		word-spacing: inherit;
		color: var(--text-secondary);
		text-decoration: underline;
		text-decoration-color: var(--border-strong);
		text-underline-offset: 3px;
		background: none;
		border: 0;
		cursor: pointer;
	}

	@media (hover: hover) {
		.all:hover {
			color: var(--text-primary);
		}
	}

	kbd {
		display: inline-grid;
		place-items: center;
		min-width: 20px;
		height: 20px;
		padding: 0 5px;
		font: inherit;
		color: var(--text-secondary);
		background: var(--bg-elevated);
		border: 1px solid var(--border-medium);
		border-radius: var(--radius-control);
	}

	/*
	 * A phone: a sheet up from the dock, where the dock's own sheets stand
	 * (src/lib/ui/Header.svelte), in one column. The box is at its foot, in
	 * reach of a thumb, and the cross that closes the sheet is beside it. The
	 * keys the sheet names are not there to press, so they are not named.
	 */
	@media (max-width: 760px) {
		.overview {
			position: fixed;
			inset: auto var(--dock-gap) calc(var(--dock-space) + 2px) var(--dock-gap);
			width: auto;
			max-height: calc(100dvh - var(--dock-space) - var(--inset-top) - 16px);
			margin: 0;
			border-radius: var(--radius-dock);
			/* It comes up into its place, where a wide window's comes down (`dialog.drop` in src/motion.css). */
			translate: 0 14px;
		}

		@starting-style {
			.overview[open] {
				translate: 0 14px;
			}
		}

		/*
		 * The keyboard is up, over the dock and the foot of the window: the sheet
		 * stands on the keys, and is no taller than what is left in sight
		 * (./keyboard.ts works both out).
		 */
		.overview[data-keys] {
			bottom: calc(var(--keys) + var(--dock-gap));
			max-height: calc(var(--seen) - var(--inset-top) - 2 * var(--dock-gap));
		}

		/*
		 * The box, last in the sheet. Its field starts where the cards and the
		 * rows over it start, and the cross ends where they end.
		 */
		.box {
			order: 1;
			gap: 0;
			padding: 8px 4px 8px 18px;
			border-top: 1px solid var(--border-medium);
			border-bottom: 0;
		}

		/* A field of its own, so the cross beside it reads as closing the sheet and not as emptying the field. */
		.query {
			display: flex;
			flex: 1;
			align-items: center;
			gap: 10px;
			min-width: 0;
			padding: 0 12px;
			border: var(--edge) solid var(--border-medium);
			border-radius: var(--radius-control);
		}

		.query:focus-within {
			border-color: var(--text-accent);
		}

		.ask {
			height: 42px;
			font-size: 16px;
		}

		.shut {
			width: 44px;
			height: 44px;
			padding: 0;
		}

		.shut-key {
			display: none;
		}

		.shut-x {
			display: block;
		}

		.body {
			grid-template-columns: minmax(0, 1fr);
			grid-template-rows: none;
			gap: 4px;
			padding: 14px 10px 18px;
		}

		.go,
		.where,
		.you,
		.around,
		.look {
			grid-column: 1;
			grid-row: auto;
		}

		/* The places first, as in a wide window's left column, then the minimap and who is around. */
		.body:not([data-searching]) .go {
			order: 1;
		}

		.where {
			order: 2;
			padding-top: 10px;
		}

		.body:not([data-searching]) .around,
		.body:not([data-searching]) .you,
		.body:not([data-searching]) .look {
			order: 3;
		}

		.body:not([data-searching]) .around h3 {
			margin-top: 10px;
		}

		.opt {
			min-height: 46px;
			font-size: 1.02rem;
		}

		.opt[data-inner] {
			min-height: 42px;
		}

		.palette {
			min-height: 44px;
		}

		.keys {
			display: none;
		}
	}
</style>
