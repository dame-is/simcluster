import { display } from './screen.svelte.ts';

/**
 * A tap that puts a popover away does only that.
 *
 * Whatever the site opens over the page is a popover, and a press anywhere
 * outside one closes it. The browser closes it as the finger lifts, and
 * then lets the same tap carry on to whatever is under it. On a phone,
 * where what opens is a sheet with the page dimmed behind it, that is the
 * dock or a room on Home: a tap meant only to put the sheet away also went
 * to About, or into a room, or put the focus in a box and brought the
 * keyboard up.
 *
 * So the popovers open when a finger (or a pen) goes down are noted, and
 * if any has been closed by the time the tap arrives as a click, the click
 * goes no further, and nor does the mousedown a touch sends before it,
 * which is what moves the focus. A tap inside a popover, or on the button
 * that opened it, closes nothing before the click, so it works as before.
 *
 * A mouse is left alone where the window is wide: there nothing dims the
 * page, the popovers hang in its corners, and a click on the page is meant
 * for the page. In a window as narrow as a phone's it gets the sheets and
 * the veil, so it is treated as a finger is.
 */
export function dismissOnly(): () => void {
	const OPEN = ':is([popover=""], [popover="auto"]):popover-open';
	let open: Element[] = [];

	const down = (event: PointerEvent) => {
		open =
			event.pointerType === 'mouse' && !display.phone ? [] : [...document.querySelectorAll(OPEN)];
	};
	const closed = () => open.some((pop) => !pop.matches(':popover-open'));
	const press = (event: MouseEvent) => {
		if (closed()) event.preventDefault();
	};
	const click = (event: MouseEvent) => {
		// A click from the keyboard, or from code, had no finger go down for it.
		const tapped = event.detail > 0 && closed();
		open = [];
		if (!tapped) return;
		event.preventDefault();
		event.stopImmediatePropagation();
	};
	// A finger that went on to scroll sends no click.
	const forget = () => (open = []);

	window.addEventListener('pointerdown', down, true);
	window.addEventListener('pointercancel', forget, true);
	window.addEventListener('mousedown', press, true);
	window.addEventListener('click', click, true);
	return () => {
		window.removeEventListener('pointerdown', down, true);
		window.removeEventListener('pointercancel', forget, true);
		window.removeEventListener('mousedown', press, true);
		window.removeEventListener('click', click, true);
	};
}
