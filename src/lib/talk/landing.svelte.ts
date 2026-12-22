/**
 * Arriving at a spot (./spots.ts): the line, reply or answer a link goes to
 * is brought into view and lit for a moment, so the eye finds it. A room, a
 * thread or a poll needs nothing more than its page. A line of a file in the
 * Tangled room is lit the same way (src/lib/forge/FileView.svelte).
 *
 * Pressing a link to where the page already is moves the page to it and
 * lights it again, which is why the presses are counted.
 */

import { EASE, play, still } from '#lib/ui/motion.ts';
import { moved } from '#lib/ui/travel.ts';

class Landing {
	/** How many spots have been gone to from this tab, so a page lands again on one it is already at. */
	n = $state(0);

	/** Going to a spot: called as its link is pressed. */
	go() {
		this.n++;
	}
}

export const landing = new Landing();

/** How long the light takes to go out, in milliseconds. */
const GLOW = 1600;

/**
 * Light something in the colour of the room it is in: it comes up at once,
 * holds for `delay`, then goes out.
 */
function light(node: Element, delay = 0) {
	play(node, [{ backgroundColor: 'color-mix(in srgb, var(--room) 18%, transparent)' }, {}], {
		duration: GLOW,
		delay,
		easing: EASE.soft,
		fill: 'backwards'
	});
}

/**
 * Bring something into the middle of the window it is in and light it,
 * once the move that brought the page in (if one is under way) is over.
 */
export async function land(node: HTMLElement) {
	await moved();
	if (!node.isConnected) return;
	node.scrollIntoView({ block: 'center', behavior: still() ? 'auto' : 'smooth' });
	light(node, 250);
}
