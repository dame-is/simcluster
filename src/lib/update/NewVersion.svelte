<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { version } from '$app/env';
	import { beforeNavigate } from '$app/navigation';
	import { page, updated } from '$app/state';
	import { clock } from '#lib/data/clock.svelte.ts';
	import { player } from '#lib/listening/player.svelte.ts';
	import { talk } from '#lib/talk/channels.svelte.ts';
	import { busy } from '#lib/ui/busy.svelte.ts';
	import FootLine from '#lib/ui/FootLine.svelte';
	import { settle, trail } from '#lib/ui/trail.svelte.ts';
	import { foot } from './foot.svelte.ts';
	import { leaveAlone, pageInUse, wordsKept, writesUnderway } from './stake.ts';
	import {
		JUST_BACK,
		LEFT,
		mayComeAlong,
		mayLoadAgain,
		mayTry,
		OFFER_AFTER,
		putBack,
		readLeft,
		toAnotherPage,
		UNTOUCHED,
		warning,
		type Left,
		type Stake
	} from './version.ts';

	/**
	 * Brings a new version of the site into a tab that is already open, at a
	 * moment when nothing is lost by it, and offers it at the foot of the
	 * window when no such moment comes. ./version.ts has when, and
	 * docs/interface.md, "New versions", the whole of it.
	 *
	 * SvelteKit does the asking, and says so in `updated`. A page is only ever
	 * as new as its server's answer, which is the newest there is: the service
	 * worker asks the network for every page first (src/service-worker/index.ts).
	 */

	const hrefOf = (url: Pick<URL, 'pathname' | 'search' | 'hash'>) =>
		`${url.pathname}${url.search}${url.hash}`;

	/** How long a page can be on its way before it is taken to have been stopped. */
	const GIVE_UP = 30_000;

	/** What this tab last left for a newer version, if it is still running it. */
	let left: Left | null = null;
	/** When the page last had a sign of the person. */
	let touched = Date.now();
	/** While a page is on its way from the server: what says it is no longer awaited. */
	let going: (() => void) | null = null;

	/** Whether the new version has been out for long enough to offer it. */
	let due = $state(false);
	let putAway = $state(false);

	const stake = (): Stake => ({
		writing: writesUnderway(),
		words: wordsKept(),
		player: !!player.track,
		page: pageInUse(page.url.pathname)
	});

	/** Whether the tab may do it by itself: only where it can keep that it has, so it never goes round and round. */
	function keep(leaving: Left): boolean {
		try {
			sessionStorage.setItem(LEFT, JSON.stringify(leaving));
			return true;
		} catch {
			return false;
		}
	}

	/** Load a page for the new version. `asked` is whether the person said to. */
	function load(href: string, y: number, asked: boolean, go: () => void): boolean {
		if (!keep({ version, at: Date.now(), href, y, chat: talk.open }) && !asked) return false;
		// The site's mark waits until the page is here.
		const arrived = busy.hold();
		const timer = setTimeout(stay, GIVE_UP);
		going = () => {
			clearTimeout(timer);
			arrived();
		};
		go();
		return true;
	}

	/** This page is the one being looked at after all: the load was stopped, or the browser has gone back to it. */
	function stay() {
		going?.();
		going = null;
	}

	const loadHere = (asked: boolean) =>
		load(hrefOf(location), window.scrollY, asked, () => location.reload());

	/** Load the page again where it stands, if the person isn't using it and nothing would be lost. */
	function loadUnused() {
		if (going || !updated.current || document.visibilityState === 'hidden') return;
		if (mayTry(left, version, Date.now()) && mayLoadAgain(stake())) loadHere(false);
	}

	beforeNavigate((nav) => {
		if (going || !updated.current || nav.willUnload || nav.shallow) return;
		// Back and forward are left to the page: the browser has already changed the address.
		if (nav.type !== 'link' && nav.type !== 'goto') return;
		if (!nav.from || !nav.to || !toAnotherPage(nav.from.url, nav.to.url)) return;
		// Coming back from signing in replaces the address it came back to, and has to.
		if (nav.from.url.pathname.startsWith('/oauth')) return;
		if (!mayTry(left, version, Date.now()) || !mayComeAlong(stake())) return;
		const { url } = nav.to;
		if (load(hrefOf(url), trail.landing ?? 0, false, () => (location.href = url.href)))
			nav.cancel();
	});

	onMount(() => {
		try {
			const was = readLeft(sessionStorage.getItem(LEFT));
			const back = putBack(was, hrefOf(location), Date.now());
			if (back.chat) talk.show();
			if (back.y) settle(back.y);
			if (was?.version === version) {
				left = { version, at: was.at };
				keep(left);
			} else {
				sessionStorage.removeItem(LEFT);
			}
		} catch {
			// Nothing is kept here, so there is nothing to put back.
		}

		// This page can be an old one itself: going back, or a phone opening a tab it
		// had put away, may take it from the browser's cache without asking the server.
		void updated.check();

		const touch = () => (touched = Date.now());
		const cameBack = async () => {
			if (document.visibilityState === 'hidden') return touch();
			const now = Date.now();
			const long = now - touched >= UNTOUCHED;
			touch();
			if (long && (await updated.check()) && Date.now() - now < JUST_BACK) loadUnused();
		};
		// Going back to a page from before, which the browser can keep whole.
		const shown = (event: PageTransitionEvent) => {
			if (event.persisted) stay();
			void cameBack();
		};
		// A part of the site whose file is gone: most likely there is a new version.
		const missing = () => void updated.check();

		const quiet = { capture: true, passive: true };
		const signs = ['pointerdown', 'pointermove', 'wheel', 'touchmove', 'keydown'] as const;
		for (const sign of signs) window.addEventListener(sign, touch, quiet);
		document.addEventListener('visibilitychange', cameBack);
		window.addEventListener('focus', cameBack);
		window.addEventListener('pageshow', shown);
		window.addEventListener('vite:preloadError', missing);
		return () => {
			for (const sign of signs) window.removeEventListener(sign, touch, quiet);
			document.removeEventListener('visibilitychange', cameBack);
			window.removeEventListener('focus', cameBack);
			window.removeEventListener('pageshow', shown);
			window.removeEventListener('vite:preloadError', missing);
		};
	});

	$effect(() => {
		if (!updated.current) return;
		const timer = setTimeout(() => (due = true), OFFER_AFTER);
		return () => clearTimeout(timer);
	});

	// In view with nobody at it: looked at each time the clock ticks.
	$effect(() => {
		void clock.now;
		if (updated.current && Date.now() - touched >= UNTOUCHED) untrack(loadUnused);
	});

	const offered = $derived(due && !putAway && !foot.taken && !leaveAlone(page.url.pathname));
	const lost = $derived.by(() => {
		void clock.now;
		return offered ? warning({ words: wordsKept(), player: !!player.track }) : null;
	});
</script>

{#if offered}
	<FootLine
		role="status"
		action="Load it"
		onaction={() => loadHere(true)}
		onclose={() => (putAway = true)}
	>
		<p>There’s a new version of the site.</p>
		{#if lost}<p class="small muted">{lost}</p>{/if}
	</FootLine>
{/if}
