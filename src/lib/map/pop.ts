/**
 * Where the boxes the map's header buttons open are hung: under the
 * button, from its left edge, kept 8px inside the window. map.css reads the
 * place from `--x`, `--y` and `--w` on `.nx-head-pop`.
 */

/** The box's place under a button at `at`, in a window `windowWidth` wide, at most `most` wide. */
export function hangUnder(
	at: { left: number; bottom: number },
	windowWidth: number,
	most = 320
): { x: number; y: number; w: number } {
	const w = Math.max(0, Math.min(most, windowWidth - 16));
	const x = Math.max(8, Math.min(at.left, windowWidth - w - 8));
	return { x: Math.round(x), y: Math.round(at.bottom + 6), w: Math.round(w) };
}

/** Hang `box` under `button`, as a popover's `beforetoggle` does. */
export function hang(button: HTMLElement | undefined, box: HTMLElement | undefined, most = 320) {
	if (!button || !box) return;
	const { x, y, w } = hangUnder(button.getBoundingClientRect(), window.innerWidth, most);
	box.style.setProperty('--x', `${x}px`);
	box.style.setProperty('--y', `${y}px`);
	box.style.setProperty('--w', `${w}px`);
}
