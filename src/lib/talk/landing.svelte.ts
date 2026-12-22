/**
 * Arriving at a spot (./spots.ts): what a link in the chat or the forum
 * goes to is brought into view and lit for a moment, so the eye finds it.
 * The chat lands on a line (`#line-…`), the forum on a reply
 * (`#reply-…`) and the icebreakers on an answer (`#answer-…`) or a reply
 * under one (`#reply-…`); a room, a thread or a poll needs nothing more
 * than its page. The same goes for a notification's link to one of them. A
 * file in the Tangled room lands on a line (`#L12`) when it is read
 * (src/lib/forge/FileView.svelte).
 *
 * Going from one page to another, the link that was pressed is carried to
 * where it goes (src/lib/ui/travel.ts), and the light comes on once it is
 * there. Pressing a link to where the page already is moves the page to it
 * and lights it again, which is why the presses are counted.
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
 * Light something for a moment in the colour of the room it is in: it comes
 * up at once, holds for `delay`, then goes out.
 */
export function light(node: Element, delay = 0) {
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
