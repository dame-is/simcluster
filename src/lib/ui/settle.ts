import { backToFoot, LEAST } from './keyboard.ts';
import { still } from './motion.ts';

/**
 * After a phone's keyboard: a page left scrolled past its own foot is put
 * back.
 *
 * To bring a field at the foot of a page over the keys, an iPhone slides the
 * page up, further than the page goes where the page is no taller than its
 * window: the chat, whose card fills the window, is the plainest case. When
 * the keys go the page should come back down with them. From iOS 26 it can be
 * left where it was, its foot halfway up the screen with nothing under it,
 * until a finger moves it. The dock is fixed to the window and is back at
 * once, so it is only the page that is out of place.
 *
 * So each time the keys go, the page is looked at: when a field loses the
 * focus, and when the part of the window in sight grows by a keyboard's worth
 * (./keyboard.ts says how much that is, and where a page left past its foot
 * belongs). A page found past its foot is slid back, and one still there a
 * second later is put back at once. Nothing is moved while a finger is on the
 * screen or while a field has the focus, when the keys may be on their way up
 * and the page is where the phone has just put it.
 *
 * Only where there is a touch screen. A page read with a mouse is never left
 * like this, and Safari on a Mac gives the same figures for a moment each
 * time a page bounces at its foot.
 *
 * src/routes/+layout.svelte starts it. docs/interface.md, "Getting about",
 * has what was seen on an iPhone and what was tried.
 */

/** How long after the keys go the page is looked at again: once they are well down, and a last time. */
const AGAIN = 350;
const LAST = 1000;
/** How long a slide back is given before anything else is tried. */
const SLIDE = 600;

/** A box that brings a keyboard up when it has the focus. */
function typing(node: EventTarget | null): boolean {
	if (!(node instanceof HTMLElement)) return false;
	if (node.isContentEditable || node instanceof HTMLTextAreaElement) return true;
	if (!(node instanceof HTMLInputElement)) return false;
	return !/^(button|checkbox|color|file|image|radio|range|reset|submit)$/.test(node.type);
}

export function settleAfterKeys(): () => void {
	const view = window.visualViewport;
	if (!view || !navigator.maxTouchPoints) return () => {};

	let timers: ReturnType<typeof setTimeout>[] = [];
	let touching = false;
	/** The least of the window that has been in sight since it last grew by a keyboard's worth. */
	let low = view.height;
	let slidAt = -Infinity;

	const look = (last: boolean) => {
		if (touching || typing(document.activeElement)) return;
		const to = backToFoot(view, {
			top: view.pageTop,
			scrolled: window.scrollY,
			page: document.documentElement.scrollHeight
		});
		if (to === null) return;
		const now = performance.now();
		const sliding = now - slidAt < SLIDE;
		if (sliding && !last) return;
		// It slides back the first time. Found still out at the last look, the slide did not take.
		const slide = !sliding && !last && !still();
		if (slide) slidAt = now;
		window.scrollTo({ top: to, behavior: slide ? 'smooth' : 'instant' });
	};

	const rest = () => {
		for (const timer of timers) clearTimeout(timer);
		timers = [];
	};
	const watch = () => {
		rest();
		look(false);
		timers = [setTimeout(look, AGAIN, false), setTimeout(look, LAST, true)];
	};

	const resized = () => {
		// A browser's own bar coming or going is less than a keyboard, and moves no page past its foot.
		if (view.height - low >= LEAST) {
			low = view.height;
			watch();
		} else {
			low = Math.min(low, view.height);
		}
	};
	const left = (event: FocusEvent) => {
		if (typing(event.target)) watch();
	};
	const taken = (event: FocusEvent) => {
		if (typing(event.target)) rest();
	};
	const touched = (event: TouchEvent) => {
		touching = event.touches.length > 0;
	};

	const quiet = { capture: true, passive: true };
	view.addEventListener('resize', resized);
	document.addEventListener('focusout', left);
	document.addEventListener('focusin', taken);
	window.addEventListener('touchstart', touched, quiet);
	window.addEventListener('touchend', touched, quiet);
	window.addEventListener('touchcancel', touched, quiet);
	return () => {
		rest();
		view.removeEventListener('resize', resized);
		document.removeEventListener('focusout', left);
		document.removeEventListener('focusin', taken);
		window.removeEventListener('touchstart', touched, quiet);
		window.removeEventListener('touchend', touched, quiet);
		window.removeEventListener('touchcancel', touched, quiet);
	};
}
