import { display } from './screen.svelte.ts';

/**
 * A tap that puts a popover away does only that.
 *
 * A press anywhere outside a popover closes it. The browser closes it as the
 * finger lifts, and then lets the same tap carry on to whatever is under it: on
 * a phone, where the page is dimmed behind the sheet, a room on Home or a tool
 * on the dock.
 *
 * So the popovers open when a finger (or a pen) goes down are noted, and if any
 * has been closed by the time the tap arrives as a click, the click goes no
 * further, and nor does the mousedown a touch sends before it, which is what
 * moves the focus. A tap inside a popover, or on the button that opened it,
 * closes nothing before the click.
 *
 * A mouse is left alone where the window is wide: there nothing dims the page,
 * and a click on the page is meant for the page.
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
