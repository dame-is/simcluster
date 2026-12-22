/**
 * Jumping back: the trail of places this tab has been (trail.ts), kept as
 * the tab goes about, and the one move that goes back along it.
 *
 * Going back lands on the address that was last open in the place, as far
 * down the page as it was left, so a look at the chat in the middle of a
 * thread comes back to the same line of the thread. The same press again
 * goes back to the chat. The site's tools offer it as a button beside the
 * way-finding, pinned to the end of the list of places nearest its button,
 * and first in the overview (Header.svelte, Overview.svelte); Ctrl+J, or
 * ⌘J on a Mac, does it from anywhere.
 *
 * The trail is kept for the tab, in its session storage, so that it lasts
 * through a reload and a new tab starts with none. It is never sent
 * anywhere, and nobody else can see it.
 *
 * `follow()` has to be called while the layout is being set up, since it
 * listens to the router.
 */

import { afterNavigate, beforeNavigate, goto } from '$app/navigation';
import { page } from '$app/state';
import {
	addressOf,
	arrive,
	backFrom,
	leave,
	placeOf,
	recentFrom,
	titleIn,
	trailFrom,
	type Stop
} from './trail.ts';

const KEY = 'simcluster:trail';

/** How long a page that is still coming in is given to grow tall enough to be scrolled back down, in frames. */
const SETTLE_FRAMES = 60;

const hrefOf = (url: Pick<URL, 'pathname' | 'search' | 'hash'>) =>
	`${url.pathname}${url.search}${url.hash}`;

/**
 * Scroll the window down to where a page was left. A page that is still
 * filling in may not be that tall yet, so it is tried again each frame for
 * a moment, until it gets there or the person scrolls, presses or types.
 */
function settle(y: number) {
	const events = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;
	let frames = 0;
	let stopped = false;
	const stop = () => {
		stopped = true;
		for (const name of events) removeEventListener(name, stop, true);
	};
	for (const name of events) addEventListener(name, stop, { capture: true, passive: true });
	const step = () => {
		if (stopped) return;
		window.scrollTo({ top: y, behavior: 'instant' });
		if (Math.abs(window.scrollY - y) < 2 || ++frames > SETTLE_FRAMES) return stop();
		requestAnimationFrame(step);
	};
	step();
}

class Trail {
	stops = $state.raw<Stop[]>([]);
	/** A jump under way: where to, and how far down to scroll once it is there. */
	#jumping: { href: string; y: number } | null = null;

	/** The places to offer from here, newest first; the first is where going back goes. */
	recent(most = 4): Stop[] {
		return recentFrom(this.stops, page.url.pathname, most);
	}

	/**
	 * Where going back goes from here, for a button to offer: never only where
	 * the way up goes, which has its own.
	 */
	get back(): Stop | null {
		return this.recent(1)[0] ?? null;
	}

	/** Whether there is anywhere at all to go back to from here, the way up included. */
	get any(): boolean {
		return backFrom(this.stops, page.url.pathname) !== null;
	}

	/** Start keeping the trail. Call once, from the layout, while it is being set up. */
	follow() {
		try {
			this.stops = trailFrom(JSON.parse(sessionStorage.getItem(KEY) ?? 'null'));
		} catch {
			this.stops = [];
		}

		// The page being left remembers where it was and how far down; the next page is arrived at.
		beforeNavigate(({ from }) => {
			if (!from) return;
			const href = hrefOf(from.url);
			const at = placeOf(from.url.pathname);
			this.#keep(
				leave(this.stops, href, window.scrollY, at ? titleIn(document.title, at) : undefined)
			);
		});

		afterNavigate(({ to }) => {
			if (!to) return;
			const href = hrefOf(to.url);
			this.#keep(arrive(this.stops, href));
			const jump = this.#jumping;
			this.#jumping = null;
			if (jump?.href === addressOf(href)) settle(jump.y);
		});
	}

	/**
	 * Go back to a place on the trail: by default where going back goes from
	 * here, which may be up when there is nowhere else. Returns whether there
	 * was anywhere to go.
	 */
	jump(stop: Stop | null = backFrom(this.stops, page.url.pathname)): boolean {
		if (!stop) return false;
		this.#jumping = { href: stop.href, y: stop.y ?? 0 };
		// The scroll is put back once there (`settle`), and the focus stays where it is: on the
		// button that jumped, it is ready to jump straight back.
		goto(stop.href, { reset: false }).catch(() => (this.#jumping = null));
		return true;
	}

	/**
	 * For a link to a place on the trail: a plain press jumps, so the page
	 * comes back as far down as it was. A press that opens it in a new tab or
	 * window is left to the browser.
	 */
	press(event: MouseEvent, stop: Stop) {
		if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
			return;
		}
		event.preventDefault();
		this.jump(stop);
	}

	/** Forget everywhere but here, for when someone signs out: a stop can carry the title of something only members see. */
	forget() {
		this.#keep(arrive([], hrefOf(page.url)));
	}

	#keep(stops: Stop[]) {
		this.stops = stops;
		try {
			sessionStorage.setItem(KEY, JSON.stringify(stops));
		} catch {
			// The trail just won't outlast a reload.
		}
	}
}

export const trail = new Trail();
